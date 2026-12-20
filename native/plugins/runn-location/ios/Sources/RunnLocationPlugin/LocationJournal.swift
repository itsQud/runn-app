import Foundation
import SQLite3

struct JournalFailure: Error {}

struct RunnNativePoint {
    let t: Int64
    let lat: Double
    let lon: Double
    let accuracy: Double
    let altitude: Double?
    let gap: Bool
    var js: [String: Any] {
        var r: [String: Any] = ["t": t, "lat": lat, "lon": lon, "accuracy": accuracy]
        if let altitude { r["altitude"] = altitude }
        if gap { r["breakBefore"] = true }
        return r
    }
}

struct RunnNativeSession {
    let id: String
    let owner: String
    let sport: String
    let started: Int64
    var active: Int64
    var elapsed: Int64
    var state: String
    var count: Int
    var summary: [String: Any] {
        ["id": id, "sport": sport, "startedAt": started, "activeMs": active, "pointCount": count]
    }
}

// One journal per native app installation. Only the location engine's main queue calls it.
final class LocationJournal {
    private var db: OpaquePointer?
    private static let transient = unsafeBitCast(-1, to: sqlite3_destructor_type.self)
    init() throws {
        var dir = try FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true).appendingPathComponent("runn-private-location", isDirectory: true)
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true, attributes: [.protectionKey: FileProtectionType.completeUntilFirstUserAuthentication])
        var options = URLResourceValues(); options.isExcludedFromBackup = true
        try dir.setResourceValues(options)
        guard sqlite3_open_v2(dir.appendingPathComponent("journal.sqlite").path, &db, SQLITE_OPEN_READWRITE | SQLITE_OPEN_CREATE | SQLITE_OPEN_FULLMUTEX, nil) == SQLITE_OK else {
            if let db { sqlite3_close(db) }; db=nil; throw JournalFailure()
        }
        try exec("PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=1000; PRAGMA secure_delete=ON;")
        try exec("""
          CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY, owner TEXT NOT NULL, sport TEXT NOT NULL, started INTEGER NOT NULL, active INTEGER NOT NULL, state TEXT NOT NULL, count INTEGER NOT NULL, elapsed INTEGER NOT NULL DEFAULT 0);
          CREATE INDEX IF NOT EXISTS session_owner_state ON sessions(owner,state,started DESC);
          CREATE TABLE IF NOT EXISTS raw(id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,t INTEGER NOT NULL,lat REAL NOT NULL,lon REAL NOT NULL,acc REAL NOT NULL,alt REAL,speed REAL,PRIMARY KEY(id,t));
          CREATE TABLE IF NOT EXISTS processed(id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,t INTEGER NOT NULL,lat REAL NOT NULL,lon REAL NOT NULL,acc REAL NOT NULL,alt REAL,gap INTEGER NOT NULL,PRIMARY KEY(id,t));
        """)
        let columns = try rows("PRAGMA table_info(sessions)", []) { st in
            sqlite3_column_text(st,1).map { String(cString: $0) } ?? ""
        }
        if !columns.contains("elapsed") {
            try exec("ALTER TABLE sessions ADD COLUMN elapsed INTEGER NOT NULL DEFAULT 0")
        }
        // A killed process cannot continue a WhenInUse workout by silently restarting it.
        try exec("UPDATE sessions SET state='paused' WHERE state='recording'")
    }
    deinit { if let db { sqlite3_close(db) } }
    private func exec(_ sql: String) throws {
        guard sqlite3_exec(db, sql, nil, nil, nil) == SQLITE_OK else { throw JournalFailure() }
    }
    private func statement<T>(_ sql: String, _ args: [Any?], _ body: (OpaquePointer) throws -> T) throws -> T {
        var ptr: OpaquePointer?
        guard sqlite3_prepare_v2(db, sql, -1, &ptr, nil) == SQLITE_OK, let st = ptr else { throw JournalFailure() }
        defer { sqlite3_finalize(st) }
        for (i,v) in args.enumerated() {
            let k = Int32(i + 1), rc: Int32
            if let s = v as? String { rc = sqlite3_bind_text(st, k, s, -1, Self.transient) }
            else if let n = v as? Int64 { rc = sqlite3_bind_int64(st, k, n) }
            else if let n = v as? Int { rc = sqlite3_bind_int64(st, k, Int64(n)) }
            else if let d = v as? Double { rc = sqlite3_bind_double(st, k, d) }
            else if v == nil { rc = sqlite3_bind_null(st, k) }
            else { throw JournalFailure() }
            guard rc == SQLITE_OK else { throw JournalFailure() }
        }
        return try body(st)
    }
    private func write(_ sql: String, _ args: [Any?]) throws {
        try statement(sql, args) { st in guard sqlite3_step(st) == SQLITE_DONE else { throw JournalFailure() } }
    }
    private func rows<T>(_ sql: String, _ args: [Any?], decode: (OpaquePointer) -> T) throws -> [T] {
        try statement(sql,args) { st in
            var rows: [T] = []
            while true {
                switch sqlite3_step(st) {
                case SQLITE_ROW: rows.append(decode(st))
                case SQLITE_DONE: return rows
                default: throw JournalFailure()
                }
            }
        }
    }
    func save(_ s: RunnNativeSession) throws {
        try write("INSERT INTO sessions(id,owner,sport,started,active,state,count,elapsed) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET active=excluded.active,state=excluded.state,count=excluded.count,elapsed=excluded.elapsed WHERE sessions.owner=excluded.owner AND sessions.started=excluded.started AND sessions.sport=excluded.sport", [s.id,s.owner,s.sport,s.started,s.active,s.state,s.count,s.elapsed])
        guard sqlite3_changes(db)==1 else { throw JournalFailure() }
    }
    func store(_ s: RunnNativeSession, _ updates: [(raw: RunnNativePoint, speed: Double?, processed: RunnNativePoint?)]) throws {
        try exec("BEGIN IMMEDIATE")
        do {
            // Validate ownership before any samples are written; rollback both sets together.
            try save(s)
            for (p,speed,q) in updates {
                try write("INSERT OR IGNORE INTO raw VALUES(?,?,?,?,?,?,?)", [s.id,p.t,p.lat,p.lon,p.accuracy,p.altitude,speed])
                if let q { try write("INSERT INTO processed VALUES(?,?,?,?,?,?,?)", [s.id,q.t,q.lat,q.lon,q.accuracy,q.altitude,q.gap ? 1 : 0]) }
            }
            try exec("COMMIT")
        } catch { try? exec("ROLLBACK"); throw error }
    }
    private func get(_ whereSQL: String, _ values: [Any?]) throws -> [RunnNativeSession] {
        try rows("SELECT id,owner,sport,started,active,state,count,elapsed FROM sessions " + whereSQL, values) { st in
            func str(_ i: Int32) -> String { sqlite3_column_text(st, i).map { String(cString: $0) } ?? "" }
            return RunnNativeSession(id: str(0),owner: str(1),sport: str(2),started: sqlite3_column_int64(st,3),active: sqlite3_column_int64(st,4),elapsed: sqlite3_column_int64(st,7),state: str(5),count: Int(sqlite3_column_int(st,6)))
        }
    }
    func session(_ owner: String, _ id: String) throws -> RunnNativeSession? {
        try get("WHERE owner=? AND id=?",[owner,id]).first
    }
    func unfinished(_ owner: String) throws -> RunnNativeSession? {
        try get("WHERE owner=? AND state='paused' ORDER BY started DESC LIMIT 1",[owner]).first
    }
    func pending(_ owner: String) throws -> [RunnNativeSession] {
        try get("WHERE owner=? AND state='finished' ORDER BY started LIMIT 100",[owner])
    }
    func points(_ s: RunnNativeSession) throws -> [RunnNativePoint] {
        try rows("SELECT t,lat,lon,acc,alt,gap FROM processed WHERE id=? ORDER BY t ASC", [s.id]) { st in
            RunnNativePoint(t:sqlite3_column_int64(st,0),lat:sqlite3_column_double(st,1),lon:sqlite3_column_double(st,2),accuracy:sqlite3_column_double(st,3),altitude:sqlite3_column_type(st,4) == SQLITE_NULL ? nil : sqlite3_column_double(st,4),gap:sqlite3_column_int(st,5) != 0)
        }
    }
    func remove(_ owner: String, _ id: String) throws {
        try write("DELETE FROM sessions WHERE owner=? AND id=? AND state='finished'",[owner,id])
        try? exec("PRAGMA wal_checkpoint(TRUNCATE)")
    }
    func discard(_ owner: String, _ id: String) throws {
        try write("DELETE FROM sessions WHERE owner=? AND id=? AND state<>'recording'",[owner,id])
        try? exec("PRAGMA wal_checkpoint(TRUNCATE)")
    }
}
