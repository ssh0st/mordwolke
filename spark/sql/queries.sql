-- datacenters
SELECT d.datacenterId AS entity, COUNT(*) AS samples, ROUND(AVG(t.cpu), 3) AS cpu, ROUND(AVG(t.ram), 3) AS ram, ROUND(AVG(t.latency), 3) AS latency
FROM period t JOIN servers s ON t.serverId = s.serverId JOIN datacenters d ON s.datacenterId = d.datacenterId
GROUP BY d.datacenterId ORDER BY entity;
-- top_servers
SELECT serverId AS entity, COUNT(*) AS samples, ROUND(AVG(cpu), 3) AS cpu, ROUND(AVG(ram), 3) AS ram, MAX(cpu) AS maxCpu
FROM period GROUP BY serverId ORDER BY cpu DESC, entity LIMIT 20;
-- errors
SELECT datacenterId AS entity, SUM(errors) AS errors, SUM(requests) AS requests
FROM period GROUP BY datacenterId ORDER BY entity;
-- incidents
SELECT p.datacenterId AS entity, COUNT(i.eventId) AS incidents
FROM period p LEFT JOIN incidents i ON i.eventId = p.eventId GROUP BY p.datacenterId ORDER BY entity;
-- latency
SELECT serverId AS entity, ROUND(AVG(latency), 3) AS latency, percentile_approx(latency, 0.95) AS p95
FROM period WHERE available GROUP BY serverId ORDER BY latency DESC, entity;
-- timeline
SELECT date_trunc('minute', ts) AS time, datacenterId AS entity, COUNT(*) AS samples, ROUND(AVG(cpu), 3) AS cpu, ROUND(AVG(ram), 3) AS ram, SUM(errors) AS errors
FROM period GROUP BY date_trunc('minute', ts), datacenterId ORDER BY time, entity;
