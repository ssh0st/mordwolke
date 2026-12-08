<script lang="ts">
  import type { Snippet } from "svelte";
  interface Props {
    label: string;
    value: number | string | null;
    unit?: string;
    detail?: string;
    tone?: "normal" | "good" | "warning" | "critical";
    icon?: Snippet;
  }
  let {
    label,
    value,
    unit = "",
    detail,
    tone = "normal",
    icon,
  }: Props = $props();
  const number = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 1 });
  const formatted = $derived(
    typeof value === "number"
      ? Number.isFinite(value)
        ? number.format(value)
        : "—"
      : (value ?? "—"),
  );
</script>

<div class="metric" data-tone={tone}>
  <div class="heading">
    <span>{label}</span>{#if icon}<span class="icon" aria-hidden="true"
        >{@render icon()}</span
      >{/if}
  </div>
  <div class="reading">
    {formatted}{#if unit && formatted !== "—"}<span class="unit">{unit}</span
      >{/if}
  </div>
  {#if detail}<div class="detail">{detail}</div>{/if}
</div>

<style>
  .metric { display: flex; flex-direction: column; min-width: 0; gap: .5rem; padding: 16px 20px; background: var(--surface); color: var(--text); }
  .heading { display: flex; justify-content: space-between; align-items: center; gap: 6px; color: var(--muted); font-size: 12px; font-weight: 560; }
  .icon { display: inline-flex; color: var(--muted); }
  .icon :global(svg) { width: 16px; height: 16px; stroke-width: 1.6px; }
  .reading { font-size: clamp(25px, 2.6vw, 38px); font-variant-numeric: tabular-nums; font-weight: 610; letter-spacing: -.065em; line-height: 1.1; overflow-wrap: anywhere; }
  .unit { color: var(--muted); font-size: .5em; margin-left: .22em; letter-spacing: normal; }
  .detail { color: var(--muted); font-size: 11px; }
  [data-tone="warning"] .reading, [data-tone="warning"] .icon { color: var(--warning); }
  [data-tone="critical"] .reading { color: var(--critical); }
  [data-tone="good"] .reading { color: var(--good); }
  @media (max-width: 760px) { .metric { padding: 13px; } }
</style>
