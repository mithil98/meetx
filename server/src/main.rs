mod app;
mod config;
mod secrets;
mod store;
mod types;
mod video;
mod waiting;

use tokio::net::TcpListener;

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    // Without Docker the settings are in .env. Real environment variables win over the file.
    dotenvy::from_path("../.env").ok();
    let config = config::Config::read()?;
    let listener = TcpListener::bind((config.host.as_str(), config.port)).await?;
    println!("MeetX API on http://localhost:{}", config.port);

    let app = app::router(config)?;
    tokio::select! {
        result = async { axum::serve(listener, app).await } => result?,
        _ = stop_signal() => {}
    }
    Ok(())
}

/// "docker stop" sends SIGTERM. In a container this program is process 1, and Linux ignores the signal there
/// unless we handle it.
#[cfg(unix)]
async fn stop_signal() {
    use tokio::signal::unix::{SignalKind, signal};
    signal(SignalKind::terminate()).expect("SIGTERM can be handled").recv().await;
}

#[cfg(not(unix))]
async fn stop_signal() {
    std::future::pending().await
}
