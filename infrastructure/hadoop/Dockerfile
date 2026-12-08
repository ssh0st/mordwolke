FROM node:22-bookworm-slim AS node
FROM eclipse-temurin:11-jre-jammy
COPY --from=node /usr/local/bin/node /usr/local/bin/node
ENV HADOOP_HOME=/opt/hadoop HADOOP_CONF_DIR=/opt/hadoop/etc/hadoop HADOOP_HEAPSIZE_MAX=160 HADOOP_LOG_DIR=/tmp/hadoop-logs HADOOP_MAPRED_HOME=/opt/hadoop
ENV PATH="/opt/hadoop/bin:/opt/hadoop/sbin:${PATH}"
ADD hadoop-3.4.3-aarch64.tar.gz /opt/
RUN mv /opt/hadoop-3.4.3 /opt/hadoop && mkdir -p /state /tmp/hadoop-logs && node --version
COPY *.xml /opt/hadoop/etc/hadoop/
COPY entry.sh /opt/start-hadoop
ENTRYPOINT ["/bin/bash","/opt/start-hadoop"]
