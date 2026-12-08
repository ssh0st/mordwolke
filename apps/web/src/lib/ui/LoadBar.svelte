<script lang="ts">
  let { value, label = "Нагрузка" }: { value: number | null; label?: string } =
    $props();
  const percent = $derived(
    value !== null && Number.isFinite(value)
      ? Math.min(100, Math.max(0, value))
      : null,
  );
  const number = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 1 });
</script>

<div class="load">
  {#if percent !== null}
    <meter min="0" max="100" value={percent} aria-label={label}
      >{number.format(percent)} %</meter
    >
    <span>{number.format(percent)} %</span>
  {:else}
    <span aria-label={label + " — нет данных"}>—</span>
  {/if}
</div>

<style>
  .load {
    display: flex;
    align-items: center;
    justify-content: flex-start;
    gap: 0.5rem;
    min-width: 4.8rem;
    font-size: 0.77rem;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  meter {
    appearance: none;
    width: clamp(3rem, 7vw, 6.5rem);
    height: 0.32rem;
    border: 0;
    border-radius: 4px;
    background: var(--track);
  }
  meter::-webkit-meter-bar {
    background: var(--track);
    border: 0;
    border-radius: 4px;
    height: 0.32rem;
  }
  meter::-webkit-meter-optimum-value {
    background: var(--fill);
    border-radius: 4px;
  }
  meter::-moz-meter-bar {
    background: var(--fill);
    border-radius: 4px;
  }
</style>
