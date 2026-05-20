use clap::Parser;
use rust_sysmonitor_ai::cli::{AgentCommands, Cli, Commands, ControllerCommands};

#[test]
fn parses_once_command() {
    let cli = Cli::try_parse_from([
        "rust-sysmonitor",
        "once",
        "--collector",
        "cpu",
        "--config",
        "./config/sysmonitor.toml",
    ])
    .expect("parse once command");

    match cli.command {
        Commands::Once { collector, config } => {
            assert_eq!(collector, "cpu");
            assert_eq!(config, std::path::PathBuf::from("./config/sysmonitor.toml"));
        }
        _ => panic!("expected once command"),
    }
}

#[test]
fn parses_remediate_dry_run() {
    let cli = Cli::try_parse_from([
        "rust-sysmonitor",
        "remediate",
        "--event",
        "./tests/fixtures/high_disk_event.json",
        "--dry-run",
    ])
    .expect("parse remediate command");

    match cli.command {
        Commands::Remediate { event, dry_run } => {
            assert!(dry_run);
            assert_eq!(
                event,
                std::path::PathBuf::from("./tests/fixtures/high_disk_event.json")
            );
        }
        _ => panic!("expected remediate command"),
    }
}

#[test]
fn parses_agent_run_command() {
    let cli = Cli::try_parse_from([
        "rust-sysmonitor",
        "agent",
        "run",
        "--config",
        "./config/agent.toml",
    ])
    .expect("parse agent run command");

    match cli.command {
        Commands::Agent {
            command: AgentCommands::Run { config },
        } => {
            assert_eq!(config, std::path::PathBuf::from("./config/agent.toml"));
        }
        _ => panic!("expected agent run command"),
    }
}

#[test]
fn parses_controller_run_command() {
    let cli = Cli::try_parse_from([
        "rust-sysmonitor",
        "controller",
        "run",
        "--config",
        "./config/controller.toml",
    ])
    .expect("parse controller run command");

    match cli.command {
        Commands::Controller {
            command: ControllerCommands::Run { config },
        } => {
            assert_eq!(config, std::path::PathBuf::from("./config/controller.toml"));
        }
        _ => panic!("expected controller run command"),
    }
}
