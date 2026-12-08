<script lang="ts">
  import { page } from "$app/state";
  import { invalidate } from "$app/navigation";
  import {
    Activity,
    Cpu,
    Database,
    Server,
    TriangleAlert,
    Download,
    ArrowUpRight,
    RefreshCw,
    Clock3,
    Layers3,
  } from "@lucide/svelte";
  import { MetricCard, LoadBar, StatusBadge, TimeSeriesChart } from "$lib/ui";
  import Button from "$lib/components/ui/button/button.svelte";
  import {
    client,
    csv,
    fmt,
    when,
    reason,
    type Alert,
    type Result,
  } from "$lib/client";
  import type { PageData } from "./$types";
  let { data }: { data: PageData } = $props();
  let field = $state<"cpu" | "ram">("cpu"),
    exportError = $state(""),
    exporting = $state(false);

  const lastWindow = $derived(data.windows.at(-1)?.start);
  const recent = $derived(lastWindow ? data.windows.filter(w =>
    Date.parse(w.start) > Date.parse(lastWindow!) - 60 * 60 * 1000
  ) : []);
  const series = $derived(
    Array.from(new Set(recent.map((w) => w.entity))).sort().map((name) => ({
      name,
      points: recent
        .filter((w) => w.entity === name)
        .map((w) => [w.start, w[field]] as const),
    })),
  );
  const sqlLabels: Record<string, string> = {
    datacenters: "Нагрузка по ЦОД",
    top_servers: "Топ серверов",
    errors: "Ошибки",
    incidents: "Инциденты",
    latency: "Задержка",
    timeline: "Ряд по минутам",
    server: "Сводка по серверу",
    dc: "Инциденты по ЦОД",
  };
  const names: Record<string, string> = {
    samples: "Замеры",
    rows: "Замеры",
    cpu: "CPU, %",
    ram: "RAM, %",
    maxCpu: "Пик CPU, %",
    avgCpu: "Средняя CPU, %",
    avgRam: "Средняя RAM, %",
    incidents: "Инциденты",
    errors: "Ошибки",
    requests: "Запросы",
    latency: "Задержка, мс",
    p95: "P95, мс",
    overloads: "Перегрузки",
    min: "Минимумы",
    max: "Максимумы",
    time: "Начало окна",
  };
  function values(row: Result) {
    return Object.entries(row).filter(([k]) => k in names);
  }
  function param(k: string) {
    return page.url.searchParams.get(k) ?? "";
  }
  let filters = $state<Record<string, string>>({});
  const filterLocation = $derived(page.url.pathname + page.url.search);
  const filterFields = [
    "search",
    "datacenter",
    "status",
    "sort",
    "severity",
    "engine",
    "analysis",
    "fromDay",
    "toDay",
  ];
  $effect(() => {
    const url = new URL(filterLocation, "http://localhost");
    filters = Object.fromEntries(
      filterFields.map((k) => [
        k,
        url.searchParams.get(k) ?? (k === "sort" ? "serverId" : ""),
      ]),
    );
  });
  function link(k: string, v: string) {
    const p = new URLSearchParams(page.url.search);
    p.set(k, v);
    return "?" + p;
  }
  async function download() {
    exporting = true;
    exportError = "";
    try {
      const q = new URLSearchParams(data.query);
      q.set("limit", "500");
      const result: Result[] = [];
      let total = 0,
        snapshot = "";
      for (let p = 1; p === 1 || result.length < total; p++) {
        q.set("page", String(p));
        const a = await client(fetch).analytics(q);
        const signature = a.runs
          .map((r) => r.run)
          .sort()
          .join();
        if (p > 1 && signature !== snapshot)
          throw Error("Результаты обновились. Повторите экспорт.");
        snapshot = signature;
        total = a.total;
        result.push(...a.items);
        if (!a.items.length) break;
      }
      const url = URL.createObjectURL(
        new Blob([csv(result)], { type: "text/csv;charset=utf-8" }),
      );
      const a = document.createElement("a");
      a.href = url;
      a.download = "cloud-analytics.csv";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    } catch (e) {
      exportError = String(e);
    } finally {
      exporting = false;
    }
  }
</script>

<svelte:head><title>{data.title} · MordWolke</title></svelte:head>
<div class="page-title">
  <div class="page-heading">
    <h1>{data.title}</h1>
    {#if !data.error && (data.view === "incidents" || (data.view === "servers" && !data.id))}
      <span class="result-count" title="Всего по выбранным фильтрам">{fmt(data.total)}</span>
    {/if}
  </div>
  {#if data.view === "analytics"}<Button
      class="control"
      disabled={exporting || !data.total}
      onclick={download}
      ><Download size={15} />{exporting ? "Экспорт…" : "Скачать CSV"}</Button
    >{:else}<Button class="control refresh" aria-label="Обновить" title="Обновить данные" onclick={() => invalidate("cloud:live")}
      ><RefreshCw size={16} /></Button
    >{/if}
</div>
{#if exportError}<p class="error">{exportError}</p>{/if}
{#snippet empty(text: string)}<div class="empty">
    <Layers3 size={22} /><span>{text}</span>
  </div>{/snippet}
{#snippet alerts(rows: Alert[])}
  {#if rows.length}<div class="scroll">
      <table>
        <thead
          ><tr
            ><th>Сервер</th><th>Причина</th><th>Уровень</th><th
              >Время (Саратов)</th
            ></tr
          ></thead
        ><tbody
          >{#each rows as row}<tr
              ><td><a href={"/servers/" + row.serverId}>{row.serverId}</a></td
              ><td>{row.reasons.map((r) => reason[r] ?? r).join(", ")}</td><td
                ><StatusBadge
                  tone={row.severity === "critical" ? "critical" : "warning"}
                  label={row.severity === "critical"
                    ? "Критический"
                    : "Предупреждение"}
                /></td
              ><td class="mono">{when(row.timestamp)}</td></tr
            >{/each}</tbody
        >
      </table>
    </div>{:else}{@render empty("Инцидентов по заданным условиям нет")}{/if}
{/snippet}
{#snippet chart()}
  <section class="panel">
    <div class="panel-head">
      <div class="panel-title">
        <Activity size={18} />
        <h2>Нагрузка за час</h2>
      </div>
      <div class="segments">
        <button class:sel={field === "cpu"} aria-pressed={field === "cpu"} onclick={() => (field = "cpu")}
          >CPU</button
        ><button class:sel={field === "ram"} aria-pressed={field === "ram"} onclick={() => (field = "ram")}
          >RAM</button
        >
      </div>
    </div>
    <div class="chart-pad">
      <TimeSeriesChart
        {series}
        label="Нагрузка по времени"
        unit="%"
        max={100}
        height={228}
      />
    </div>
    <div class="panel-note">
      <span><Clock3 size={13} /> Окно</span>
      {#if data.id}<span>1 мин</span>{:else}
        <div class="segments" aria-label="Длительность окна">
          {#each ["1", "5"] as minutes}
            <a class:sel={(param("minutes") || "1") === minutes} aria-current={(param("minutes") || "1") === minutes ? "true" : undefined} href={link("minutes", minutes)}>{minutes} мин</a>
          {/each}
        </div>
      {/if}
      {#if lastWindow}<time class="window-time" datetime={lastWindow} title="Начало последнего окна, Саратов">{when(lastWindow)}</time>{/if}
    </div>
  </section>
{/snippet}
{#snippet paging()}
  {#if data.total > data.limit}<div class="paging">
      <span>Страница {data.page} из {Math.ceil(data.total / data.limit)}</span
      >{#if data.page > 1}<a href={link("page", String(data.page - 1))}>Назад</a
        >{/if}{#if data.page * data.limit < data.total}<a
          href={link("page", String(data.page + 1))}>Далее</a
        >{/if}
    </div>{/if}
{/snippet}
{#if data.error}<div class="error" role="alert">{data.error}</div>
{:else if data.view === "" && data.summary}
  {@const s = data.summary}
  <div class="kpis">
    <MetricCard
      label="Серверы"
      value={s.total}
      detail={s.active + " доступны · " + s.down + " недоступны"}
      >{#snippet icon()}<Server />{/snippet}</MetricCard
    >
    <MetricCard label="Средняя загрузка CPU" value={s.cpu} unit="%"
      >{#snippet icon()}<Cpu />{/snippet}</MetricCard
    >
    <MetricCard label="Использование RAM" value={s.ram} unit="%"
      >{#snippet icon()}<Database />{/snippet}</MetricCard
    >
    <MetricCard
      label="Серверы с инцидентами"
      value={s.incidents}
      tone={s.incidents ? "warning" : "normal"}
      >{#snippet icon()}<TriangleAlert />{/snippet}</MetricCard
    >
  </div>
  <div class="dashboard-grid">
    {@render chart()}
    <section class="panel">
      <div class="panel-head">
        <h2>Дата-центры</h2>
        <a href="/datacenters" aria-label="Все дата-центры"
          ><ArrowUpRight size={17} /></a
        >
      </div>
      {#each data.centers as dc}<div class="dc-row">
          <div>
            <strong>{dc._id}</strong><small
              >{dc.active} из {dc.servers} доступны</small
            >
          </div>
          <LoadBar value={dc.cpu} label="CPU" />
        </div>{:else}{@render empty(
          "Площадки появятся после первого замера",
        )}{/each}
    </section>
  </div>
  <section class="panel">
    <div class="panel-head">
      <h2>Последние инциденты</h2>
      <a href="/incidents" aria-label="Весь журнал инцидентов"><ArrowUpRight size={17} /></a>
    </div>
    {@render alerts(data.alerts)}
  </section>
  <section class="panel">
    <div class="panel-head"><h2>События серверов</h2></div>
    {#each s.events as e}<div class="event">
        <span>{e.message}</span><a href={"/servers/" + e.serverId}
          >{e.serverId}</a
        ><time>{when(e.timestamp)}</time>
      </div>{:else}{@render empty("Событий пока нет")}{/each}
  </section>
{:else if data.view === "servers" && !data.id}
  <form class="filters">
    <label
      >Поиск<input
        name="search"
        bind:value={filters.search}
        placeholder="Имя сервера"
      /></label
    ><label
      >Дата-центр<select name="datacenter" bind:value={filters.datacenter}
        ><option value="">Все площадки</option>{#each data.centers as dc}<option
            value={dc._id}>{dc._id}</option
          >{/each}</select
      ></label
    >
    <label
      >Доступность<select name="status" bind:value={filters.status}
        ><option value="">Все статусы</option><option value="up"
          >Доступен</option
        ><option value="down">Недоступен</option></select
      ></label
    >
    <label
      >Сортировка<select name="sort" bind:value={filters.sort}
        ><option value="serverId">Имя</option><option value="cpu">CPU ↓</option
        ><option value="ram">RAM ↓</option></select
      ></label
    ><Button class="control" type="submit">Применить</Button>
  </form>
  <section class="panel">
    {#if data.servers.length}<div class="scroll">
        <table>
          <thead
            ><tr
              ><th>Сервер</th><th>Площадка</th><th>Состояние</th><th>CPU</th><th
                >RAM</th
              ><th>Ответ, мс</th></tr
            ></thead
          ><tbody
            >{#each data.servers as s}<tr
                ><td><a href={"/servers/" + s.serverId}>{s.serverId}</a></td><td
                  >{s.datacenterId}</td
                ><td
                  ><StatusBadge
                    tone={s.available ? "good" : "critical"}
                    label={s.available ? "Доступен" : "Недоступен"}
                  /></td
                ><td><LoadBar value={s.cpu} /></td><td
                  ><LoadBar value={s.ram} /></td
                ><td>{fmt(s.latency)}</td></tr
              >{/each}</tbody
          >
        </table>
      </div>{:else}{@render empty("Серверы не найдены")}{/if}{@render paging()}
  </section>
{:else if data.view === "servers" && data.server}
  {@const s = data.server}
  <div class="detail-line">
    <a href="/servers">← Все серверы</a><strong>{s.datacenterId}</strong
    ><StatusBadge
      tone={s.available ? "good" : "critical"}
      label={s.available ? "Доступен" : "Недоступен"}
    /><time>{when(s.timestamp)}</time>
  </div>
  <div class="kpis">
    <MetricCard label="CPU" value={s.cpu} unit="%" /><MetricCard
      label="RAM"
      value={s.ram}
      unit="%"
    /><MetricCard label="Диск" value={s.disk} unit="%" /><MetricCard
      label="Температура"
      value={s.temperature}
      unit="°C"
    />
  </div>
  {@render chart()}
  <div class="kpis">
    <MetricCard
      label="Входящий трафик"
      value={s.netIn}
      unit="Мбит/с"
    /><MetricCard
      label="Исходящий трафик"
      value={s.netOut}
      unit="Мбит/с"
    /><MetricCard label="Ошибки за замер" value={s.errors} /><MetricCard
      label="Время ответа"
      value={s.latency}
      unit="мс"
    />
  </div>
  <section class="panel">
    <div class="panel-head"><h2>История инцидентов</h2></div>
    {@render alerts(data.alerts)}
  </section>
{:else if data.view === "datacenters"}
  <div class="centers">
    {#each data.centers as dc}<section class="panel">
        <div class="panel-head">
          <h2>{dc._id}</h2>
          <StatusBadge
            label={dc.active === dc.servers ? "Доступен" : "Частичный отказ"}
            tone={dc.active === dc.servers ? "good" : "warning"}
          />
        </div>
        <div class="dc-body">
          <p>{dc.active} из {dc.servers} серверов доступны</p>
          <LoadBar label="CPU" value={dc.cpu} /><LoadBar
            label="RAM"
            value={dc.ram}
          />
          <p>Ошибок за последние замеры <strong>{dc.errors}</strong></p>
          <a href={"/servers?datacenter=" + dc._id}>Серверы площадки ↗</a>
        </div>
      </section>{:else}{@render empty(
        "Площадки пока не зарегистрированы",
      )}{/each}
  </div>
{:else if data.view === "incidents"}
  <form class="filters">
    <label
      >Поиск<input
        name="search"
        placeholder="Сервер, код причины или ID"
        bind:value={filters.search}
      /></label
    ><label
      >Уровень<select name="severity" bind:value={filters.severity}
        ><option value="">Все уровни</option><option value="critical"
          >Критический</option
        ><option value="warning">Предупреждение</option></select
      ></label
    ><Button class="control" type="submit">Применить</Button>
  </form>
  <section class="panel">
    {@render alerts(data.alerts)}{@render paging()}
  </section>
{:else if data.view === "analytics"}
  <form class="filters">
    <label
      >Движок<select name="engine" bind:value={filters.engine}
        ><option value="">Оба движка</option><option value="mr"
          >MapReduce</option
        ><option value="sql">Spark SQL</option></select
      ></label
    ><label
      >Расчёт<select name="analysis" bind:value={filters.analysis}
        ><option value="">Все расчёты</option
        >{#each Object.entries(sqlLabels) as [key, v]}<option value={key}
            >{v}</option
          >{/each}</select
      ></label
    ><label
      >С (UTC)<input
        type="date"
        name="fromDay"
        bind:value={filters.fromDay}
      /></label
    ><label
      >По (UTC)<input
        type="date"
        name="toDay"
        bind:value={filters.toDay}
      /></label
    ><Button class="control" type="submit">Применить</Button>
  </form>
  {#each data.runs as r}<div class="run">
      <strong>{r._id === "mr" ? "MapReduce" : "Spark SQL"}</strong>
      {fmt(r.rows)} наблюдений <span>·</span>
      {when(r.from)} — {when(r.to)}
    </div>{/each}
  <section class="panel">
    <div class="panel-head">
      <h2>Результаты расчётов</h2>
      <span class="count">{data.total}</span>
    </div>
    {#if data.rows.length}<div class="scroll">
        <table>
          <thead
            ><tr><th>Расчёт</th><th>Объект</th><th>Показатели</th></tr></thead
          ><tbody
            >{#each data.rows as r}<tr
                ><td
                  ><strong>{sqlLabels[r.analysis] ?? r.analysis}</strong><small
                    >{r.engine}</small
                  ></td
                ><td>{r.entity}</td><td class="results"
                  >{#each values(r) as [k, v]}{#if typeof v === "object" && v}<details
                      >
                        <summary>{names[k]}</summary>{Object.entries(v)
                          .map(([m, n]) => m + " " + fmt(Number(n)))
                          .join(" · ")}
                      </details>{:else}<span
                        >{names[k]}
                        <b>{typeof v === "number" ? fmt(v) : String(v)}</b
                        ></span
                      >{/if}{/each}</td
                ></tr
              >{/each}</tbody
          >
        </table>
      </div>{:else}{@render empty(
        "Результатов для выбранного периода нет",
      )}{/if}{@render paging()}
  </section>
{:else if data.view === "infrastructure"}
  <section class="panel">
    <div class="panel-head"><h2>Компоненты кластера</h2></div>
    {#each data.checks as c}<div class="service">
        <strong>{c.name}</strong><span>{c.detail}</span><StatusBadge
          tone={c.ok ? "good" : "warning"}
          label={c.ok ? "Доступен" : "Требует внимания"}
        />
      </div>{/each}
  </section>
  <div class="links">
    {#each [["NameNode", 19870], ["ResourceManager", 18088], ["Spark Master", 18080], ["Spark Streaming", 14040]] as [label, port]}<a
        class="control"
        href={"http://" + page.url.hostname + ":" + port}
        target="_blank"
        rel="noreferrer">{label}<ArrowUpRight size={14} /></a
      >{/each}
  </div>
{/if}
