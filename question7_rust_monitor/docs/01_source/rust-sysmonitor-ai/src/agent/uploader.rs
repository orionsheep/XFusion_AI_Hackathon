use serde::Serialize;
use serde::de::DeserializeOwned;
use std::time::Duration;

use crate::agent::{AgentRegistration, EventEnvelope, HeartbeatRequest};
use crate::controller::task::{AgentTaskPollResponse, TaskResult};
use crate::error::{MonitorError, Result};

#[derive(Clone)]
pub struct AgentUploader {
    client: reqwest::Client,
    base_url: String,
}

impl AgentUploader {
    pub fn new(base_url: &str) -> Self {
        let client = match reqwest::Client::builder()
            .timeout(Duration::from_secs(3))
            .build()
        {
            Ok(client) => client,
            Err(_) => reqwest::Client::new(),
        };
        Self {
            client,
            base_url: base_url.trim_end_matches('/').to_string(),
        }
    }

    pub async fn register(&self, registration: &AgentRegistration) -> Result<()> {
        let _: serde_json::Value = self.post_json("/api/agents/register", registration).await?;
        Ok(())
    }

    pub async fn heartbeat(&self, heartbeat: &HeartbeatRequest) -> Result<()> {
        let _: serde_json::Value = self.post_json("/api/agents/heartbeat", heartbeat).await?;
        Ok(())
    }

    pub async fn upload_event(&self, envelope: &EventEnvelope) -> Result<()> {
        let _: serde_json::Value = self.post_json("/api/events", envelope).await?;
        Ok(())
    }

    pub async fn poll_task(&self, host_id: &str) -> Result<AgentTaskPollResponse> {
        self.get_json(&format!("/api/agents/{host_id}/tasks/next"))
            .await
    }

    pub async fn submit_task_result(&self, result: &TaskResult) -> Result<()> {
        let _: serde_json::Value = self
            .post_json(&format!("/api/tasks/{}/result", result.task_id), result)
            .await?;
        Ok(())
    }

    async fn post_json<T, R>(&self, path: &str, value: &T) -> Result<R>
    where
        T: Serialize + ?Sized,
        R: DeserializeOwned,
    {
        let url = format!("{}{}", self.base_url, path);
        let response = self
            .client
            .post(url)
            .json(value)
            .send()
            .await
            .map_err(|err| MonitorError::RuntimeError(format!("agent upload failed: {err}")))?;
        if !response.status().is_success() {
            return Err(MonitorError::RuntimeError(format!(
                "controller returned status {}",
                response.status()
            )));
        }
        response.json::<R>().await.map_err(|err| {
            MonitorError::RuntimeError(format!("controller response parse failed: {err}"))
        })
    }

    async fn get_json<R>(&self, path: &str) -> Result<R>
    where
        R: DeserializeOwned,
    {
        let url = format!("{}{}", self.base_url, path);
        let response = self
            .client
            .get(url)
            .send()
            .await
            .map_err(|err| MonitorError::RuntimeError(format!("agent fetch failed: {err}")))?;
        if !response.status().is_success() {
            return Err(MonitorError::RuntimeError(format!(
                "controller returned status {}",
                response.status()
            )));
        }
        response.json::<R>().await.map_err(|err| {
            MonitorError::RuntimeError(format!("controller response parse failed: {err}"))
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::event::SystemEvent;

    #[tokio::test]
    async fn unavailable_controller_returns_error() {
        let uploader = AgentUploader::new("http://127.0.0.1:1");
        let envelope = EventEnvelope {
            host_id: "vm-1".to_string(),
            role: "test".to_string(),
            timestamp: 1,
            event: SystemEvent::info("test", "summary", "ok"),
            ai_report: None,
        };
        assert!(uploader.upload_event(&envelope).await.is_err());
    }
}
