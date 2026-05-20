use std::path::PathBuf;

use clap::{Parser, Subcommand};

#[derive(Debug, Parser)]
#[command(name = "rust-sysmonitor")]
#[command(about = "Rust skeleton for the openEuler sysmonitor rewrite")]
pub struct Cli {
    #[command(subcommand)]
    pub command: Commands,
}

#[derive(Debug, Subcommand)]
pub enum Commands {
    Run {
        #[arg(long, default_value = "./config/sysmonitor.toml")]
        config: PathBuf,
    },
    CheckConfig {
        #[arg(long, default_value = "./config/sysmonitor.toml")]
        config: PathBuf,
    },
    Once {
        #[arg(long)]
        collector: String,
        #[arg(long, default_value = "./config/sysmonitor.toml")]
        config: PathBuf,
    },
    Explain {
        #[arg(long)]
        event: PathBuf,
    },
    Remediate {
        #[arg(long)]
        event: PathBuf,
        #[arg(long)]
        dry_run: bool,
    },
    Agent {
        #[command(subcommand)]
        command: AgentCommands,
    },
    Controller {
        #[command(subcommand)]
        command: ControllerCommands,
    },
    Dashboard {
        #[arg(long, default_value = "./config/controller.toml")]
        config: PathBuf,
    },
}

#[derive(Debug, Subcommand)]
pub enum AgentCommands {
    Run {
        #[arg(long, default_value = "./config/agent.toml")]
        config: PathBuf,
    },
}

#[derive(Debug, Subcommand)]
pub enum ControllerCommands {
    Run {
        #[arg(long, default_value = "./config/controller.toml")]
        config: PathBuf,
    },
    Status {
        #[arg(long, default_value = "./config/controller.toml")]
        config: PathBuf,
    },
}
