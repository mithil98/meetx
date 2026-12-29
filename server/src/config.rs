use std::env;

pub struct Config {
    /// Only this computer by default. In Docker it is 0.0.0.0, because requests come from outside the container.
    pub host: String,
    pub port: u16,
    pub api_key: String,
    pub api_secret: String,
    /// Address given to browsers.
    pub livekit_url: String,
    /// Address this server uses itself. In Docker the video server has another name than in the browser.
    pub livekit_internal_url: String,
    pub data_folder: String,
}

impl Config {
    pub fn read() -> Result<Config, String> {
        let livekit_url = required("LIVEKIT_URL")?;
        Ok(Config {
            host: optional("HOST", "127.0.0.1"),
            port: optional("PORT", "3001").parse().map_err(|_| "PORT is not a valid port number.")?,
            api_key: required("LIVEKIT_API_KEY")?,
            api_secret: required("LIVEKIT_API_SECRET")?,
            livekit_internal_url: optional("LIVEKIT_INTERNAL_URL", &livekit_url),
            livekit_url,
            data_folder: optional("DATA_FOLDER", "../data"),
        })
    }
}

fn required(name: &str) -> Result<String, String> {
    env::var(name)
        .ok()
        .filter(|value| !value.is_empty())
        .ok_or_else(|| format!("{name} is missing. Run \"npm run dev\" once, or copy .env.example to .env."))
}

fn optional(name: &str, default: &str) -> String {
    env::var(name).unwrap_or_else(|_| default.to_owned())
}
