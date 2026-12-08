<script lang="ts">
  import type { StatusTone } from "./series";
  let { label, tone = "neutral" }: { label: string; tone?: StatusTone } =
    $props();
</script>

<span class="badge" data-tone={tone}
  ><span class="dot" aria-hidden="true"></span>{label}</span
>

<style>
  .badge {
    --neutral-text: #435665;
    --neutral-bg: #edf1f4;
    --good-text: #10684c;
    --good-bg: #dcf4e9;
    --warning-text: #865909;
    --warning-bg: #fcf0d7;
    --critical-text: #96353e;
    --critical-bg: #fbe4e6;
    display: inline-flex;
    width: fit-content;
    max-width: 100%;
    align-items: center;
    gap: 0.38rem;
    border-radius: 0.33rem;
    padding: 0.2rem 0.43rem;
    font-size: 0.71rem;
    line-height: 1.2;
    font-weight: 600;
    color: var(--neutral-text);
    background: var(--neutral-bg);
  }
  :global([data-theme="dark"]) .badge,
  :global(.dark) .badge {
    --neutral-text: #c0cbd2;
    --neutral-bg: #2e3b45;
    --good-text: #95debe;
    --good-bg: #233e36;
    --warning-text: #f0c47c;
    --warning-bg: #453b28;
    --critical-text: #ffabb2;
    --critical-bg: #482d35;
  }
  .dot {
    width: 0.38rem;
    height: 0.38rem;
    flex-shrink: 0;
    border-radius: 50%;
    background: currentColor;
  }
  [data-tone="good"] {
    color: var(--good-text);
    background: var(--good-bg);
  }
  [data-tone="warning"] {
    color: var(--warning-text);
    background: var(--warning-bg);
  }
  [data-tone="critical"] {
    color: var(--critical-text);
    background: var(--critical-bg);
  }
</style>
