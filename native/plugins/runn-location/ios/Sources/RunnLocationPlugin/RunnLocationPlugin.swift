import Capacitor
import CoreLocation
import Foundation
import UIKit

@objc(RunnLocationPlugin)
public final class RunnLocationPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "RunnLocationPlugin"
    public let jsName = "RunnLocation"
    public let pluginMethods: [CAPPluginMethod] = ["status","start","pause","resume","finish","pending","read","acknowledge","discard"].compactMap { CAPPluginMethod(name: $0, returnType: CAPPluginReturnPromise) }

    private func operate(_ call: CAPPluginCall, _ fn: @escaping (RunnLocationEngine, String) throws -> [String: Any]) {
        DispatchQueue.main.async {
            do { call.resolve(try fn(RunnLocationEngine.shared, Self.owner(call))) }
            catch let e as RecorderIssue { call.reject(e.rawValue, e.rawValue) }
            catch { call.reject("Location storage unavailable", "storage") }
        }
    }
    private static func owner(_ call: CAPPluginCall) throws -> String {
        guard let owner = call.getString("ownerId"), !owner.isEmpty, owner.utf8.count <= 200, RunnApiPlugin.allowsRecordingOwner(owner) else { throw RecorderIssue.invalid }
        return owner
    }
    private static func id(_ call: CAPPluginCall) throws -> String {
        guard let id = call.getString("id"), let uuid = UUID(uuidString: id) else { throw RecorderIssue.invalid }
        return uuid.uuidString.lowercased()
    }
    @objc public func status(_ c: CAPPluginCall) { operate(c) { try $0.status($1) } }
    @objc public func pending(_ c: CAPPluginCall) { operate(c) { ["recordings":try $0.journal().pending($1).map(\.summary)] } }
    @objc public func read(_ c: CAPPluginCall) { operate(c) { try $0.read($1, Self.id(c)) } }
    @objc public func acknowledge(_ c: CAPPluginCall) { operate(c) { try $0.acknowledge($1, Self.id(c)); return [:] } }
    @objc public func discard(_ c: CAPPluginCall) { operate(c) { try $0.discard($1, Self.id(c)); return [:] } }
    @objc public func pause(_ c: CAPPluginCall) { operate(c) { try $0.transition($1, "paused") } }
    @objc public func finish(_ c: CAPPluginCall) { operate(c) { try $0.transition($1, "finished") } }
    @objc public func resume(_ c: CAPPluginCall) { operate(c) { try $0.resume($1) } }
    @objc public func start(_ c: CAPPluginCall) {
        DispatchQueue.main.async {
            do {
                let owner=try Self.owner(c), id=try Self.id(c)
                guard let sport=c.getString("sport"), sport=="run" || sport=="walk" else { throw RecorderIssue.invalid }
                try RunnLocationEngine.shared.begin(owner,id,sport,c.getBool("autoPause") ?? false) { result in
                    switch result {
                    case .success(let status): c.resolve(status)
                    case .failure(let e): c.reject(e.rawValue,e.rawValue)
                    }
                }
            } catch let e as RecorderIssue { c.reject(e.rawValue,e.rawValue) }
            catch { c.reject("Location storage unavailable", "storage") }
        }
    }
}

private enum RecorderIssue: String, Error {
    case invalid, busy, missing, permission, foreground, configuration, storage
}

// All bridge calls and Core Location manager callbacks run on the main queue;
// it remains independent of Javascript or WebView timer lifetimes.
private final class RunnLocationEngine: NSObject, CLLocationManagerDelegate {
    static let shared = RunnLocationEngine()
    private let lm = CLLocationManager()
    private var db: LocationJournal?
    private var session: RunnNativeSession?
    private var last: RunnNativePoint?
    private var currentAccuracy: Double?
    private var lastSignal: Int64 = 0
    private var needsBreak = true
    private var segmentClock: TimeInterval?
    private var activeAtSegmentStart: Int64 = 0
    private var lastRawTimestamp: Int64 = 0
    private var distance: Double = 0
    private var moving: Int64 = 0
    private var smoothedPace: Double?
    private var lastElevation: Double?
    private var elevationGain: Double = 0
    private var comparableHeights = 0
    private var autoPause = false
    private var autopauseSince: Int64?
    private var autoPaused = false
    private var waiting: ((Result<[String: Any], RecorderIssue>) -> Void)?
    private static let maxWall: Int64 = 86_400_000
    private static let maximumPoints = 8_000 // Keeps a native upload inside the web/proxy JSON budget.
    private static var now: Int64 { Int64((Date().timeIntervalSince1970 * 1000).rounded()) }
    private static var uptime: TimeInterval { ProcessInfo.processInfo.systemUptime }

    private override init() {
        super.init()
        lm.delegate=self
        lm.desiredAccuracy=kCLLocationAccuracyBestForNavigation
        lm.distanceFilter=kCLDistanceFilterNone
        lm.activityType = .fitness
        lm.pausesLocationUpdatesAutomatically=false
    }
    func journal() throws -> LocationJournal {
        if let db { return db }
        let opened=try LocationJournal(); db=opened; return opened
    }
    private var authorized: Bool { lm.authorizationStatus == .authorizedAlways || lm.authorizationStatus == .authorizedWhenInUse }
    private func checkForeground() throws {
        guard UIApplication.shared.applicationState == .active else { throw RecorderIssue.foreground }
        guard let modes=Bundle.main.object(forInfoDictionaryKey:"UIBackgroundModes") as? [String], modes.contains("location") else { throw RecorderIssue.configuration }
    }
    private func setup(_ s: RunnNativeSession) throws {
        let points=try journal().points(s)
        last=points.last;lastRawTimestamp=max(s.started-1,last?.t ?? 0)
        distance=0;moving=0;lastElevation=nil;elevationGain=0;comparableHeights=0
        for i in points.indices {
            elevation(points[i])
            if i>0 && !points[i].gap { measure(points[i-1],points[i]) }
        }
        smoothedPace=nil;session=s; currentAccuracy=nil;lastSignal=0;needsBreak=true
        segmentClock=nil;autoPaused=false;autopauseSince=nil
    }
    private func find(_ owner: String) throws -> RunnNativeSession? {
        if let s=session {
            if s.owner==owner { return s }
            if s.state=="recording" { return nil } // Never reveal or displace another owner's active capture.
        }
        if let saved=try journal().unfinished(owner) { try setup(saved); return saved }
        return nil
    }
    private func active(_ s: RunnNativeSession) -> Int64 {
        let wall=min(Self.maxWall,max(0,Self.now-s.started))
        let present=segmentClock.map { activeAtSegmentStart + Int64(max(0,(Self.uptime-$0)*1000)) } ?? s.active
        return min(wall,present)
    }
    func status(_ owner: String) throws -> [String: Any] {
        guard let s=try find(owner) else { return ["state":"idle"] }
        var r=s.summary
        r["state"]=s.state; r["activeMs"]=active(s); r["distanceM"]=distance; r["movingMs"]=moving
        r["elapsedMs"]=s.state=="recording" ? min(Self.maxWall,max(s.elapsed,Self.now-s.started)) : s.elapsed
        if comparableHeights>=3 { r["elevationGainM"]=elevationGain }
        if let last { r["lastPoint"]=last.js }
        let accuracy: Double? = Self.now-lastSignal<=15_000 ? currentAccuracy : nil
        if let accuracy { r["accuracyM"]=accuracy }
        if let smoothedPace, s.state=="recording", !autoPaused, accuracy != nil, let last, Self.now-last.t<=10_000 { r["currentPaceSecondsPerKm"]=smoothedPace }
        r["quality"] = lm.accuracyAuthorization == .reducedAccuracy ? "reduced" : (accuracy.map { $0 <= 10 ? "good" : ($0 <= 30 ? "fair" : "weak") } ?? "waiting")
        if autoPaused { r["autoPaused"]=true }
        // Core Location exposes no constellation/carrier evidence for a fused fix on iOS.
        return r
    }
    func read(_ owner: String, _ id: String) throws -> [String: Any] {
        let j=try journal()
        guard let s=try j.session(owner,id) else { throw RecorderIssue.missing }
        var r: [String: Any]=["id":s.id,"sport":s.sport,"startedAt":s.started,"activeMs":s.active,"points":try j.points(s).map(\.js)]
        if session?.id==id && session?.owner==owner { r["activeMs"]=active(s) }
        return ["recording":r]
    }
    func acknowledge(_ owner: String, _ id: String) throws {
        try journal().remove(owner,id)
        if session?.id==id && session?.owner==owner && session?.state=="finished" { session=nil;last=nil }
    }
    func discard(_ owner: String, _ id: String) throws {
        let j=try journal()
        guard let s=try j.session(owner,id) else { return }
        guard s.state != "recording" else { throw RecorderIssue.busy }
        try j.discard(owner,id)
        if session?.id==id && session?.owner==owner { session=nil;last=nil }
    }
    func begin(_ owner: String, _ id: String, _ sport: String, _ auto: Bool, _ completion: @escaping (Result<[String: Any], RecorderIssue>) -> Void) throws {
        try checkForeground()
        let j=try journal()
        guard waiting==nil, session?.state != "recording", try j.unfinished(owner)==nil, try j.session(owner,id)==nil else { throw RecorderIssue.busy }
        let launch: (Result<[String: Any], RecorderIssue>) -> Void = { [weak self] result in
            guard let self else { completion(.failure(.storage)); return }
            do {
                _=try result.get()
                try self.checkForeground()
                guard self.authorized else { throw RecorderIssue.permission }
                let s=RunnNativeSession(id:id,owner:owner,sport:sport,started:Self.now,active:0,elapsed:0,state:"recording",count:0)
                try j.save(s);try self.setup(s)
                self.autoPause=auto
                self.enableUpdates(s)
                completion(.success(try self.status(owner)))
            } catch let e as RecorderIssue { completion(.failure(e)) }
            catch { completion(.failure(.storage)) }
        }
        if lm.authorizationStatus == .notDetermined { waiting=launch;lm.requestWhenInUseAuthorization() }
        else if authorized { launch(.success([:])) }
        else { throw RecorderIssue.permission }
    }
    func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        if let method=waiting, manager.authorizationStatus != .notDetermined {
            waiting=nil
            let granted=authorized
            DispatchQueue.main.async { method(granted ? .success([:]) : .failure(.permission)) }
        } else if !authorized, let s=session, s.state=="recording" { failClosed(s) }
    }
    private func enableUpdates(_ s: RunnNativeSession) {
        activeAtSegmentStart=s.active;segmentClock=Self.uptime;needsBreak=true;smoothedPace=nil
        lm.allowsBackgroundLocationUpdates=true
        lm.showsBackgroundLocationIndicator=true
        lm.startUpdatingLocation()
    }
    func resume(_ owner: String) throws -> [String: Any] {
        try checkForeground()
        guard authorized else { throw RecorderIssue.permission }
        guard var s=try find(owner),s.state=="paused" else { throw RecorderIssue.missing }
        if Self.now-s.started >= Self.maxWall-60_000 || s.count >= Self.maximumPoints { return try transition(owner,"finished") }
        s.state="recording";try journal().save(s);session=s
        autoPaused=false;autopauseSince=nil
        enableUpdates(s)
        return try status(owner)
    }
    func transition(_ owner: String, _ to: String) throws -> [String: Any] {
        guard var s=try find(owner),s.state=="recording" || s.state=="paused" else { throw RecorderIssue.missing }
        s.active=active(s);s.elapsed=min(Self.maxWall,max(s.elapsed,Self.now-s.started));s.state=to
        lm.stopUpdatingLocation();lm.allowsBackgroundLocationUpdates=false
        segmentClock=nil;autoPaused=false;autopauseSince=nil;needsBreak=true
        session=s;try journal().save(s)
        return try status(owner)
    }
    private func failClosed(_ s: RunnNativeSession) {
        // With storage/authorization failure stop sampling; a prior durable checkpoint stays recoverable.
        lm.stopUpdatingLocation();lm.allowsBackgroundLocationUpdates=false
        var p=s;p.active=active(s);p.elapsed=min(Self.maxWall,max(s.elapsed,Self.now-s.started));p.state="paused";segmentClock=nil;autoPaused=false;needsBreak=true;session=p
        try? journal().save(p)
    }

    func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        guard let s=session,s.state=="recording" else { return }
        currentAccuracy=nil;lastSignal=0;needsBreak=true;smoothedPace=nil
        if (error as? CLError)?.code == .denied { failClosed(s) }
    }
    func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard var s=session,s.state=="recording",authorized else { return }
        let now=Self.now
        var updates: [(raw: RunnNativePoint, speed: Double?, processed: RunnNativePoint?)] = []
        for loc in locations.sorted(by: { $0.timestamp<$1.timestamp }) {
            let t=Int64((loc.timestamp.timeIntervalSince1970*1000).rounded())
            // Delayed batches are accepted in timestamp order. Cached pre-start fixes,
            // duplicates and samples outside the server's wall-day bound do not leak in.
            guard t>=s.started,t>lastRawTimestamp,t<=min(now+5_000,s.started+Self.maxWall),s.count<Self.maximumPoints else { continue }
            let xy=loc.coordinate, acc=loc.horizontalAccuracy
            guard CLLocationCoordinate2DIsValid(xy),acc.isFinite,acc>0 else { continue }
            lastRawTimestamp=t
            let rawAltitude=loc.verticalAccuracy>=0 && loc.altitude.isFinite ? loc.altitude : nil
            let speed=loc.speed.isFinite && loc.speed>=0 ? loc.speed : nil
            let raw=RunnNativePoint(t:t,lat:xy.latitude,lon:xy.longitude,accuracy:acc,altitude:rawAltitude,gap:false)
            if t>=lastSignal { lastSignal=t;currentAccuracy=acc }
            guard acc<=30, manager.accuracyAuthorization == .fullAccuracy else {
                // A short bad fix need not split the route; time-gap policy handles persistent loss.
                updates.append((raw,speed,nil));continue
            }
            if autoPause, let speed, loc.speedAccuracy>=0, loc.speedAccuracy<=1, acc<=15 {
                // Confidence and several consecutive fix timestamps, never a JS timer.
                if speed+loc.speedAccuracy<0.7 {
                    if autopauseSince==nil { autopauseSince=t }
                    if !autoPaused, let first=autopauseSince, t-first>=12_000 {
                        s.active=active(s);segmentClock=nil;autoPaused=true;needsBreak=true;smoothedPace=nil
                    }
                } else {
                    autopauseSince=nil
                    if autoPaused && speed-loc.speedAccuracy>0.6 {
                        activeAtSegmentStart=s.active;segmentClock=Self.uptime;autoPaused=false;needsBreak=true
                    }
                }
            } else if !autoPaused { autopauseSince=nil }
            if autoPaused { updates.append((raw,speed,nil));continue }
            let p=filtered(raw,loc.verticalAccuracy,s.sport)
            if let p {
                if let before=last, !p.gap { measure(before,p) } else { smoothedPace=nil }
                elevation(p);needsBreak=false;last=p;s.count+=1
            }
            updates.append((raw,speed,p))
        }
        s.active=active(s);s.elapsed=min(Self.maxWall,max(s.elapsed,now-s.started));session=s
        do {
            if !updates.isEmpty { try journal().store(s,updates) }
            if s.count>=Self.maximumPoints || now-s.started>=Self.maxWall-60_000 { _=try transition(s.owner,"finished") }
        } catch { failClosed(s) }
    }
    private func metres(_ a: RunnNativePoint, _ b: RunnNativePoint) -> Double {
        let k=Double.pi/180
        let h=pow(sin((b.lat-a.lat)*k/2),2)+cos(a.lat*k)*cos(b.lat*k)*pow(sin((b.lon-a.lon)*k/2),2)
        return 12_742_017.6*asin(sqrt(max(0,min(1,h))))
    }
    private func measure(_ a: RunnNativePoint, _ b: RunnNativePoint) {
        let dt=b.t-a.t
        if dt>0 && dt<30_000 {
            let d=metres(a,b)
            distance+=d
            if d*1000/Double(dt)>=0.45 {
                moving+=dt
                let candidate=Double(dt)/d
                smoothedPace=smoothedPace.map { 0.30*candidate+0.70*$0 } ?? candidate
            }
        }
    }
    private func elevation(_ p: RunnNativePoint) {
        if p.gap { lastElevation=nil }
        guard let altitude=p.altitude else { lastElevation=nil;return }
        if let prior=lastElevation {
            comparableHeights+=1
            let change=altitude-prior
            if abs(change)>=5 {
                if change>0 { elevationGain+=change }
                lastElevation=altitude
            }
        } else { lastElevation=altitude }
    }
    private func filtered(_ p: RunnNativePoint, _ verticalAccuracy: Double, _ sport: String) -> RunnNativePoint? {
        let gap=needsBreak || (last.map { p.t-$0.t>=30_000 } ?? true)
        if !gap, let a=last {
            let dt=Double(p.t-a.t)/1000, d=metres(a,p)
            // Adapt to reported uncertainty. Avoid smoothing true sharp turns into shorter routes;
            // no Kalman model is claimed without device calibration.
            let jitter=min(10,max(3,(a.accuracy+p.accuracy)*0.35))
            guard dt>=0.95,d>=jitter,d/dt<=(sport=="run" ? 12 : 5) else { return nil }
        }
        let altitude=p.altitude.flatMap { v in (verticalAccuracy>=0 && verticalAccuracy<=8 && v>=(-12_000) && v<=10_000) ? (v*10).rounded()/10 : nil }
        return RunnNativePoint(t:p.t,lat:(p.lat*10_000_000).rounded()/10_000_000,lon:(p.lon*10_000_000).rounded()/10_000_000,accuracy:max(0.01,(p.accuracy*100).rounded()/100),altitude:altitude,gap:gap)
    }
}
