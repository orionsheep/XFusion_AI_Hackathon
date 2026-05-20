#include <errno.h>
#include <stdio.h>
#include <stdlib.h>
#include <sys/types.h>
#include <sys/wait.h>
#include <unistd.h>

int main(void) {
    pid_t child = fork();
    if (child < 0) {
        perror("fork");
        return 1;
    }

    if (child == 0) {
        _exit(0);
    }

    printf("parent pid=%ld child pid=%ld\n", (long)getpid(), (long)child);
    fflush(stdout);
    sleep(300);
    return 0;
}

