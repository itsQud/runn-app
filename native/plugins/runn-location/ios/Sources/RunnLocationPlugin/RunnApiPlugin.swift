import Foundation
import Security
import Capacitor

private final class RunnHttpPolicy: NSObject, URLSessionTaskDelegate, URLSessionDataDelegate, @unchecked Sendable {
    private static let cap=4*1024*1024
    private var data=Data()
    private var response:HTTPURLResponse?
    // URLSession runs its delegate on a serial operation queue.
    private let completion: (HTTPURLResponse?,Data,Error?)->Void
    init(_ completion: @escaping (HTTPURLResponse?,Data,Error?)->Void) { self.completion=completion }
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }
    func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive response: URLResponse, completionHandler: @escaping (URLSession.ResponseDisposition)->Void) {
        self.response=response as? HTTPURLResponse
        completionHandler(self.response == nil || response.expectedContentLength>Int64(Self.cap) ? .cancel : .allow)
    }
    func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive bytes: Data) {
        if data.count+bytes.count>Self.cap {dataTask.cancel();return}
        data.append(bytes)
    }
    func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
        completion(response,data,error)
        session.finishTasksAndInvalidate()
    }
}

@objc(RunnApiPlugin)
public final class RunnApiPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier="RunnApiPlugin"
    public let jsName="RunnApi"
    public let pluginMethods: [CAPPluginMethod] = ["request"].compactMap { CAPPluginMethod(name:$0,returnType:CAPPluginReturnPromise) }
    private static let serial=DispatchQueue(label:"tech.holymoly.runn.api")
    private static let sessionName="runn_session"
    private static let host="runn.holymoly.tech"
    private static let service="tech.holymoly.runn.api.session.v1"
    private struct Stored {let token:String;let owner:String;let expiry:Date}
    private static let methods:Set<String>=["GET","HEAD","POST","PUT","PATCH","DELETE"]

    @objc public func request(_ call:CAPPluginCall) {
        guard let path=call.getString("path"), path.hasPrefix("/api/"), !path.contains("\\"), !path.contains("#"),
              let url=URL(string:"https://"+Self.host+path), url.scheme=="https",url.host==Self.host,url.port==nil,
              url.user==nil,url.path.hasPrefix("/api/"),!url.path.split(separator:"/").contains(".."),
              let parts=URLComponents(url:url,resolvingAgainstBaseURL:false),
              parts.percentEncodedPath.range(of:"%2f|%5c",options:[.regularExpression,.caseInsensitive])==nil else {call.reject("Invalid RUNN request");return}
        let method=call.getString("method") ?? "GET"
        let headers=call.getObject("headers") ?? [:]
        let data=call.getString("body").map{Data($0.utf8)}
        guard Self.methods.contains(method),(data?.count ?? 0)<=4*1024*1024,
              data==nil || (method != "GET" && method != "HEAD") else {call.reject("Invalid RUNN request");return}
        Self.serial.async {
            var request=URLRequest(url:url,cachePolicy:.reloadIgnoringLocalCacheData,timeoutInterval:20)
            request.httpMethod=method; request.httpBody=data;request.httpShouldHandleCookies=false
            request.setValue("application/json",forHTTPHeaderField:"Accept")
            for k in ["content-type","x-runn-lang","x-runn-recording-owner"] {
                if let v=headers[k] as? String,v.count<=300,!v.contains("\n"),!v.contains("\r") { request.setValue(v,forHTTPHeaderField:k) }
            }
            if data != nil && request.value(forHTTPHeaderField:"content-type")==nil { request.setValue("application/json",forHTTPHeaderField:"Content-Type") }
            let stored=Self.getSession()
            if let stored=stored { request.setValue(Self.sessionName+"="+stored.token,forHTTPHeaderField:"Cookie") }
            let wait=DispatchSemaphore(value:0)
            let delegate=RunnHttpPolicy { response,body,error in
                defer{wait.signal()}
                guard error==nil,let response=response else{call.reject("Cannot reach RUNN securely");return}
                let code=response.statusCode
                let ok=(200..<300).contains(code)
                let me=method=="GET" && url.path=="/api/me"
                let logout=(method=="POST" && url.path=="/api/auth/logout") || (method=="DELETE" && url.path=="/api/me")
                if (ok && logout) || (me && code==401) {Self.clearSession()}
                else if ok && method=="POST" && (url.path=="/api/auth/login" || url.path=="/api/auth/signup") {
                    guard let header=response.value(forHTTPHeaderField:"Set-Cookie"),
                          let session=HTTPCookie.cookies(withResponseHeaderFields:["Set-Cookie":header],for:url).first(where:{
                            $0.name==Self.sessionName && $0.isSecure && $0.isHTTPOnly && $0.domain==Self.host && $0.path=="/" && Self.valid($0.value)
                          }), let expiry=session.expiresDate,expiry>Date(),let owner=Self.verifiedOwner(body),Self.saveSession(Stored(token:session.value,owner:owner,expiry:expiry)) else {call.reject("Could not save RUNN session securely");return}
                } else if ok && me && stored != nil {
                    guard let owner=Self.verifiedOwner(body) else {call.reject("Invalid RUNN profile");return}
                    if let s=stored,owner != s.owner,!Self.saveSession(Stored(token:s.token,owner:owner,expiry:s.expiry)) {call.reject("Could not save RUNN profile securely");return}
                }
                call.resolve(["status":code,"body":(300..<400).contains(code) ? "" : String(data:body,encoding:.utf8) ?? ""])
            }
            let cfg=URLSessionConfiguration.ephemeral
            cfg.httpShouldSetCookies=false; cfg.httpCookieStorage=nil; cfg.urlCache=nil
            cfg.timeoutIntervalForResource=45
            let session=URLSession(configuration:cfg,delegate:delegate,delegateQueue:nil)
            session.dataTask(with:request).resume()
            wait.wait()
        }
    }
    private static func valid(_ token:String)->Bool {token.range(of:"^[A-Za-z0-9_-]{43}$",options:.regularExpression) != nil}
    private static func verifiedOwner(_ body:Data)->String? {
        guard let json=(try? JSONSerialization.jsonObject(with:body)) as? [String:Any],
            let user=json["user"] as? [String:Any],let id=user["id"] as? String,let role=user["role"] as? String else{return nil}
        return role=="runner" && id.range(of:"^[A-Za-z0-9._-]{1,128}$",options:.regularExpression) != nil ? id : ""
    }
    static func allowsRecordingOwner(_ owner:String)->Bool { !owner.isEmpty && getSession()?.owner==owner }
    private static var query:[String:Any]{[kSecClass as String:kSecClassGenericPassword,kSecAttrService as String:service,kSecAttrAccount as String:sessionName]}
    private static func clearSession(){SecItemDelete(query as CFDictionary)}
    private static func saveSession(_ session:Stored)->Bool {
        let until=min(session.expiry.timeIntervalSince1970,Date().timeIntervalSince1970+2_592_000)
        let data=Data("\(Int64(until)):\(session.token):\(session.owner)".utf8)
        let values:[String:Any]=[kSecValueData as String:data,kSecAttrAccessible as String:kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly]
        let result=SecItemUpdate(query as CFDictionary,values as CFDictionary)
        if result==errSecSuccess{return true}
        if result != errSecItemNotFound{return false}
        return SecItemAdd(query.merging(values){a,_ in a} as CFDictionary,nil)==errSecSuccess
    }
    private static func getSession()->Stored? {
        var q=query;q[kSecReturnData as String]=true;q[kSecMatchLimit as String]=kSecMatchLimitOne
        var result:CFTypeRef?
        guard SecItemCopyMatching(q as CFDictionary,&result)==errSecSuccess,let data=result as? Data,
              let raw=String(data:data,encoding:.utf8) else { return nil }
        let parts=raw.split(separator:":",maxSplits:2,omittingEmptySubsequences:false)
        guard parts.count==3,let expiry=TimeInterval(parts[0]),expiry>Date().timeIntervalSince1970,valid(String(parts[1])),
          String(parts[2]).range(of:"^[A-Za-z0-9._-]{0,128}$",options:.regularExpression) != nil else {return nil}
        return Stored(token:String(parts[1]),owner:String(parts[2]),expiry:Date(timeIntervalSince1970:expiry))
    }
}
