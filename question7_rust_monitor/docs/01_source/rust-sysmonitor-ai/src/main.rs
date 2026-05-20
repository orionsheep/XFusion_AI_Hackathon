use clap::Parser;
use rust_sysmonitor_ai::agent::runner::run_agent;
use rust_sysmonitor_ai::ai::explanation::explain_event_file;
use rust_sysmonitor_ai::cli::{AgentCommands, Cli, Commands, ControllerCommands};
use rust_sysmonitor_ai::collectors::collector_by_name;
use rust_sysmonitor_ai::config::{load_config, validate_config};
use rust_sysmonitor_ai::controller::api::{controller_status, dashboard_info, run_controller};
use rust_sysmonitor_ai::daemon::run_daemon;
use rust_sysmonitor_ai::error::Result;
use rust_sysmonitor_ai::output::json::{print_events_json, print_json};
use rust_sysmonitor_ai::output::logger::init_logging;
use rust_sysmonitor_ai::remediate::executor::execute_remediation_file;

#[tokio::main]
async fn main() -> Result<()> {
    init_logging()?;
    let cli = Cli::parse();
    run_command(cli).await
}

async fn run_command(cli: Cli) -> Result<()> {
    match cli.command {
        Commands::Run { config } => {
            let config = load_config(&config)?;
            validate_config(&config)?;
            run_daemon(config)
        }
        Commands::CheckConfig { config } => {
            let config = load_config(&config)?;
            validate_config(&config)?;
            tracing::info!("configuration is valid");
            Ok(())
        }
        Commands::Once { collector, config } => {
            let config = load_config(&config)?;
            validate_config(&config)?;
            let mut collector = collector_by_name(&collector, &config)?;
            let events = collector.collect()?;
            print_events_json(&events)
        }
        Commands::Explain { event } => {
            let explanation = explain_event_file(&event)?;
            print_json(&explanation)
        }
        Commands::Remediate { event, dry_run } => {
            let result = execute_remediation_file(&event, dry_run)?;
            print_json(&result)
        }
        Commands::Agent { command } => match command {
            AgentCommands::Run { config } => run_agent(&config).await,
        },
        Commands::Controller { command } => match command {
            ControllerCommands::Run { config } => run_controller(&config).await,
            ControllerCommands::Status { config } => {
                let status = controller_status(&config)?;
                print_json(&status)
            }
        },
        Commands::Dashboard { config } => {
            let dashboard = dashboard_info(&config)?;
            print_json(&dashboard)
        }
    }
}
