# A stand-in for the empty Ubuntu VM: systemd, SSH and one user with a key. Only for deploy/test/full-flow.sh.
FROM ubuntu:24.04
RUN apt-get update -q && DEBIAN_FRONTEND=noninteractive apt-get install -yq systemd systemd-sysv dbus openssh-server sudo iproute2 >/dev/null \
  && useradd -m -s /bin/bash talasora && echo 'talasora:only-in-this-test' | chpasswd \
  && echo 'talasora ALL=(ALL) NOPASSWD:ALL' > /etc/sudoers.d/90-talasora && rm -f /etc/ssh/ssh_host_*
RUN printf '[Service]\nExecStartPre=\nExecStartPre=/usr/bin/ssh-keygen -A\nExecStartPre=/usr/sbin/sshd -t\n' > /tmp/k && install -D /tmp/k /etc/systemd/system/ssh.service.d/keys.conf \
  && systemctl disable ssh.socket && systemctl enable ssh.service
STOPSIGNAL SIGRTMIN+3
CMD ["/sbin/init"]
