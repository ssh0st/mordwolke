<script lang="ts">
  import { onMount } from "svelte";
  import type { EChartsType } from "echarts/core";
  import type { TimeSeries } from "./series";

  interface Props {
    series: readonly TimeSeries[];
    label?: string;
    unit?: string;
    max?: number;
    height?: number;
  }
  let {
    series,
    label = "Динамика показателей",
    unit = "",
    max,
    height = 250,
  }: Props = $props();
  let host: HTMLDivElement;
  let chart = $state.raw<EChartsType | null>(null);
  let hidden = $state<string[]>([]);
  let gridColor = $state("#e2e8ee");
  let labelColor = $state("#526170");
  let loadError = $state(false);
  let colors = $state(["#ffce28", "#9eabff", "#59c3c4"]);
  const time = new Intl.DateTimeFormat("ru-RU", {
    hour: "2-digit",
    minute: "2-digit",
  });
  const day = new Intl.DateTimeFormat("ru-RU", {
    month: "short",
    day: "numeric",
  });
  const number = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 });
  const lines = $derived(
    series.map((line, index) => {
      const data: [number, number | null][] = [];
      for (const [timestamp, value] of line.points.slice(-480)) {
        const ms =
          typeof timestamp === "number" ? timestamp : Date.parse(timestamp);
        if (!Number.isFinite(ms)) continue;
        const previous = data.at(-1)?.[0];
        if (previous !== undefined && ms - previous > 90000) data.push([previous + 60000, null]);
        data.push([
          ms,
          value !== null && Number.isFinite(value) ? value : null,
        ]);
      }
      return {
        name: line.name,
        color: line.color ?? colors[index % colors.length],
        data,
      };
    }),
  );
  const hasData = $derived(
    lines.some((line) => line.data.some(([, value]) => value !== null)),
  );
  const shown = $derived(lines.filter((line) => !hidden.includes(line.name)));
  const span = $derived.by(() => {
    let first = Infinity;
    let last = -Infinity;
    for (const line of shown) {
      for (const [ms] of line.data) {
        first = Math.min(first, ms);
        last = Math.max(last, ms);
      }
    }
    return last - first;
  });

  onMount(() => {
    let active = true;
    let instance: EChartsType | undefined;
    function syncTheme() {
      const style = getComputedStyle(host);
      colors = ["--plot-one", "--plot-two", "--plot-three"].map(key => style.getPropertyValue(key).trim());
      gridColor = style.getPropertyValue("--plot-grid").trim();
      labelColor = style.getPropertyValue("--plot-label").trim();
    }
    syncTheme();
    const theme = new MutationObserver(syncTheme);
    for (let node: HTMLElement | null = host; node; node = node.parentElement) {
      theme.observe(node, {
        attributes: true,
        attributeFilter: ["class", "data-theme", "style"],
      });
    }
    const resize = new ResizeObserver(() => instance?.resize());
    resize.observe(host);
    import("./chart-engine")
      .then(({ init }) => {
        if (active) {
          instance = init(host, undefined, { renderer: "canvas" });
          chart = instance;
        }
      })
      .catch(() => {
        if (active) loadError = true;
      });
    return () => {
      active = false;
      resize.disconnect();
      theme.disconnect();
      instance?.dispose();
    };
  });

  $effect(() => {
    if (!chart) return;
    const tickFormat = span >= 86400000 ? day : time;
    const suffix = unit ? " " + unit : "";
    chart.setOption(
      {
        animation: false,
        grid: { top: 16, right: 12, bottom: 8, left: 3, containLabel: true },
        textStyle: {
          fontFamily: "Inter, system-ui, sans-serif",
          color: labelColor,
        },
        tooltip: {
          trigger: "axis",
          confine: true,
          renderMode: "richText",
          valueFormatter: (value: number | null) =>
            value === null ? "—" : number.format(value) + suffix,
          axisPointer: {
            type: "line",
            lineStyle: { color: labelColor, type: "dashed" },
          },
        },
        xAxis: {
          type: "time",
          boundaryGap: false,
          splitNumber: 5,
          axisTick: { show: false },
          axisLine: { lineStyle: { color: gridColor } },
          axisLabel: {
            hideOverlap: true,
            color: labelColor,
            fontSize: 10,
            formatter: (ms: number) => tickFormat.format(ms),
          },
        },
        yAxis: {
          type: "value",
          min: 0,
          max,
          splitNumber: 4,
          interval: max === 100 ? 25 : undefined,
          axisLabel: {
            color: labelColor,
            fontSize: 10,
            formatter: (n: number) => number.format(n) + suffix,
          },
          splitLine: { lineStyle: { color: gridColor, type: "dashed" } },
        },
        series: shown.map((line) => ({
          type: "line",
          name: line.name,
          data: line.data,
          showSymbol: true,
          symbolSize: 3,
          connectNulls: false,
          lineStyle: { width: 2 },
          itemStyle: { color: line.color },
          emphasis: { focus: "series" },
        })),
      },
      { notMerge: true },
    );
  });

  function toggle(name: string) {
    hidden = hidden.includes(name)
      ? hidden.filter((item) => item !== name)
      : [...hidden, name];
  }
</script>

<figure aria-label={label}>
  {#if lines.length}
    <div class="legend" aria-label="Ряды данных">
      {#each lines as line (line.name)}
        <button
          type="button"
          aria-pressed={!hidden.includes(line.name)}
          onclick={() => toggle(line.name)}
        >
          <span class="swatch" style:background={line.color}></span>{line.name}
        </button>
      {/each}
    </div>
  {/if}
  <div class="plot" style:height={Math.max(140, height) + "px"}>
    <div class="viewport" bind:this={host} role="img" aria-label={label}></div>
    {#if loadError || !hasData || !shown.length}
      <div class="empty">
        {loadError
          ? "Не удалось загрузить график"
          : !hasData
            ? "За выбранный период данных нет"
            : "Выберите показатель над графиком"}
      </div>
    {/if}
  </div>
</figure>

<style>
  figure {
    margin: 0;
    min-width: 0;
    --plot-grid: var(--edge);
    --plot-label: var(--muted);
    --plot-surface: var(--surface);
  }
  .legend {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.45rem 1rem;
  }
  button {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    border: 0;
    background: transparent;
    padding: 0.25rem 0;
    color: var(--plot-label);
    font: inherit;
    font-size: 0.73rem;
    cursor: pointer;
  }
  button[aria-pressed="false"] {
    opacity: 0.6;
    text-decoration: line-through;
  }
  button:focus-visible {
    outline: 2px solid var(--fill);
    outline-offset: 3px;
    border-radius: 2px;
  }
  .swatch {
    width: 0.85rem;
    height: 0.19rem;
    border-radius: 4px;
  }
  .plot {
    position: relative;
    min-width: 0;
  }
  .viewport {
    position: absolute;
    inset: 0;
  }
  .empty {
    position: absolute;
    inset: 0;
    display: grid;
    place-content: center;
    background: var(--plot-surface);
    color: var(--plot-label);
    font-size: 0.82rem;
    text-align: center;
  }
</style>
