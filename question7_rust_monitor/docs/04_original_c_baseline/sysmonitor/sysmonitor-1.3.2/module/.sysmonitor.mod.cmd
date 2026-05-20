savedcmd_sysmonitor.mod := printf '%s\n'   sysmonitor_main.o signo_catch.o fdstat.o monitor_netdev.o | awk '!x[$$0]++ { print("./"$$0) }' > sysmonitor.mod
