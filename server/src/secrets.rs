use base64::{Engine, prelude::BASE64_URL_SAFE_NO_PAD};
use hmac::{Hmac, KeyInit, Mac};
use sha2::{Digest, Sha256};
use subtle::ConstantTimeEq;

/// A code such as "kfe-qmzu-hda". There are 26^10 of them, so guessing one is not practical.
pub fn new_code() -> String {
    let pick = |count| -> String { (0..count).map(|_| rand::random_range('a'..='z')).collect() };
    format!("{}-{}-{}", pick(3), pick(4), pick(3))
}

pub fn new_key() -> String {
    BASE64_URL_SAFE_NO_PAD.encode(rand::random::<[u8; 24]>())
}

pub fn new_id() -> String {
    uuid::Uuid::new_v4().to_string()
}

pub fn hash(text: &str) -> String {
    Sha256::digest(text).iter().map(|byte| format!("{byte:02x}")).collect()
}

/// Always takes the same time, so nobody can guess a secret letter by letter from the speed of the answer.
pub fn same(a: &str, b: &str) -> bool {
    a.as_bytes().ct_eq(b.as_bytes()).into()
}

/// A session is "code.identity.signature". Only this server can make a valid signature.
pub fn sign_session(code: &str, identity: &str, secret: &str) -> String {
    let mut signer = Hmac::<Sha256>::new_from_slice(secret.as_bytes()).expect("a key may have any length");
    signer.update(format!("session:{code}.{identity}").as_bytes());
    let signature = BASE64_URL_SAFE_NO_PAD.encode(signer.finalize().into_bytes());
    format!("{code}.{identity}.{signature}")
}

/// Returns the identity inside a session, or None if it is fake or for another meeting.
pub fn read_session(session: &str, code: &str, secret: &str) -> Option<String> {
    let mut parts = session.split('.');
    let (session_code, identity) = (parts.next()?, parts.next()?);
    if session_code != code || identity.is_empty() {
        return None;
    }
    same(session, &sign_session(code, identity, secret)).then(|| identity.to_owned())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn codes_look_like_abc_defg_hij() {
        for _ in 0..200 {
            let code = new_code();
            let lengths: Vec<usize> = code.split('-').map(str::len).collect();
            assert_eq!(lengths, [3, 4, 3], "{code}");
            assert!(code.chars().all(|c| c == '-' || c.is_ascii_lowercase()), "{code}");
        }
    }

    #[test]
    fn a_session_works_only_for_its_own_meeting_person_and_secret() {
        let session = sign_session("abc-defg-hij", "person-1", "secret");
        assert_eq!(read_session(&session, "abc-defg-hij", "secret").as_deref(), Some("person-1"));
        assert_eq!(read_session(&session, "xyz-defg-hij", "secret"), None);
        assert_eq!(read_session(&session, "abc-defg-hij", "other"), None);
        assert_eq!(read_session(&session.replace("person-1", "person-2"), "abc-defg-hij", "secret"), None);
        assert_eq!(read_session("", "abc-defg-hij", "secret"), None);
    }

    #[test]
    fn same_compares_whole_strings() {
        assert!(same("abc", "abc"));
        assert!(!same("abc", "abd"));
        assert!(!same("abc", "abcd"));
    }

    /// Both values were made by the earlier Node.js server. Host keys and sessions in browsers must keep working.
    #[test]
    fn keys_from_the_nodejs_server_still_work() {
        assert_eq!(hash("host-key"), "09f10e4bdc37a471382a5aa37101705b258c9b246fbcfa1e8727723214f1a738");
        assert_eq!(
            sign_session("abc-defg-hij", "person-1", "secret"),
            "abc-defg-hij.person-1.d2tqwZw5F3yAynsnQwffNHhhlq6FpSoOkqiXD-1QpLE"
        );
    }
}
