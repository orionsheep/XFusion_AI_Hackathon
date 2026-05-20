pub mod cpu;
pub mod custom;
pub mod disk;
pub mod fd;
pub mod file_event;
pub mod inode;
pub mod iodelay;
pub mod memory;
pub mod network;
pub mod process;
pub mod zombie;

use crate::config::AppConfig;
use crate::error::{MonitorError, Result};
use crate::event::SystemEvent;

pub trait Collector {
    fn name(&self) -> &'static str;
    fn collect(&mut self) -> Result<Vec<SystemEvent>>;
}

pub fn collector_by_name(name: &str, config: &AppConfig) -> Result<Box<dyn Collector>> {
    match name {
        "cpu" => Ok(Box::new(cpu::CpuCollector::new(&config.cpu))),
        "memory" => Ok(Box::new(memory::MemoryCollector::new(&config.memory))),
        "disk" => Ok(Box::new(disk::DiskCollector::new(&config.disk))),
        "inode" => Ok(Box::new(inode::InodeCollector::new(
            &config.inode,
            &config.disk,
        ))),
        "process" | "thread" | "threads" => {
            Ok(Box::new(process::ProcessCollector::new(&config.process)))
        }
        "fd" => Ok(Box::new(fd::FdCollector::new(&config.fd))),
        "zombie" => Ok(Box::new(zombie::ZombieCollector::new(&config.zombie))),
        "file_event" | "file-watch" | "file_watch" | "file" => Ok(Box::new(
            file_event::FileEventCollector::new(&config.file_watch),
        )),
        "network" | "net" => Ok(Box::new(network::NetworkCollector::new(&config.network))),
        "iodelay" | "io" => Ok(Box::new(iodelay::IoDelayCollector::new(&config.iodelay))),
        "custom" => Ok(Box::new(custom::CustomCollector::new(&config.custom))),
        other => Err(MonitorError::InvalidArgument(format!(
            "unknown collector '{other}'"
        ))),
    }
}

pub fn build_enabled_collectors(config: &AppConfig) -> Vec<Box<dyn Collector>> {
    let mut collectors: Vec<Box<dyn Collector>> = Vec::new();
    if config.cpu.enabled {
        collectors.push(Box::new(cpu::CpuCollector::new(&config.cpu)));
    }
    if config.memory.enabled {
        collectors.push(Box::new(memory::MemoryCollector::new(&config.memory)));
    }
    if config.disk.enabled {
        collectors.push(Box::new(disk::DiskCollector::new(&config.disk)));
    }
    if config.inode.enabled {
        collectors.push(Box::new(inode::InodeCollector::new(
            &config.inode,
            &config.disk,
        )));
    }
    if config.process.enabled {
        collectors.push(Box::new(process::ProcessCollector::new(&config.process)));
    }
    if config.fd.enabled {
        collectors.push(Box::new(fd::FdCollector::new(&config.fd)));
    }
    if config.zombie.enabled {
        collectors.push(Box::new(zombie::ZombieCollector::new(&config.zombie)));
    }
    if config.file_watch.enabled {
        collectors.push(Box::new(file_event::FileEventCollector::new(
            &config.file_watch,
        )));
    }
    if config.network.enabled {
        collectors.push(Box::new(network::NetworkCollector::new(&config.network)));
    }
    if config.iodelay.enabled {
        collectors.push(Box::new(iodelay::IoDelayCollector::new(&config.iodelay)));
    }
    if config.custom.enabled {
        collectors.push(Box::new(custom::CustomCollector::new(&config.custom)));
    }
    collectors
}
