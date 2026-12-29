//! Meetings are kept in one small SQLite file, so links still work after a restart.
use std::sync::{Mutex, MutexGuard};
use std::time::{SystemTime, UNIX_EPOCH};
use std::{fs, path::Path};

use axum::http::StatusCode;
use rusqlite::{Connection, OptionalExtension, params};

use crate::app::AppError;
use crate::types::Meeting;

const KEEP_DAYS: i64 = 90;

pub struct Store {
    db: Mutex<Connection>,
}

impl Store {
    pub fn open(folder: &str) -> Result<Store, Box<dyn std::error::Error>> {
        fs::create_dir_all(folder)?;
        let db = Connection::open(Path::new(folder).join("meetx.db"))?;
        db.execute(
            "CREATE TABLE IF NOT EXISTS meetings (code TEXT PRIMARY KEY, data TEXT NOT NULL, used_at INTEGER NOT NULL)",
            [],
        )?;
        db.execute("DELETE FROM meetings WHERE used_at < ?", [now() - KEEP_DAYS * 24 * 60 * 60 * 1000])?;
        Ok(Store { db: Mutex::new(db) })
    }

    pub fn find(&self, code: &str) -> Result<Meeting, AppError> {
        read(&self.lock(), code)
    }

    pub fn add(&self, meeting: &Meeting) -> Result<(), AppError> {
        write(&self.lock(), meeting)
    }

    /// Reads a meeting, changes it and saves it. The database stays locked the whole time, so two changes at the
    /// same moment cannot overwrite each other. Nothing is saved when `edit` refuses.
    pub fn change<T>(&self, code: &str, edit: impl FnOnce(&mut Meeting) -> Result<T, AppError>) -> Result<T, AppError> {
        let db = self.lock();
        let mut meeting = read(&db, code)?;
        let result = edit(&mut meeting)?;
        write(&db, &meeting)?;
        Ok(result)
    }

    fn lock(&self) -> MutexGuard<'_, Connection> {
        self.db.lock().expect("no code panics while it holds the database")
    }
}

fn read(db: &Connection, code: &str) -> Result<Meeting, AppError> {
    let data: Option<String> = db
        .prepare_cached("SELECT data FROM meetings WHERE code = ?")?
        .query_row([code], |row| row.get(0))
        .optional()?;
    let data = data
        .ok_or(AppError::Refused(StatusCode::NOT_FOUND, "No meeting has this code. Check the link and try again."))?;
    Ok(serde_json::from_str(&data)?)
}

fn write(db: &Connection, meeting: &Meeting) -> Result<(), AppError> {
    db.prepare_cached("INSERT OR REPLACE INTO meetings (code, data, used_at) VALUES (?, ?, ?)")?.execute(params![
        meeting.code,
        serde_json::to_string(meeting)?,
        now()
    ])?;
    Ok(())
}

/// Milliseconds since 1970.
fn now() -> i64 {
    SystemTime::now().duration_since(UNIX_EPOCH).expect("the clock is after 1970").as_millis() as i64
}
