<script lang="ts">
  import "./theme.css";
  import { onMount } from "svelte";
  import { page, navigating } from "$app/state";
  import { invalidate } from "$app/navigation";
  import {
    LayoutDashboard,
    Server,
    Building2,
    TriangleAlert,
    ChartNoAxesCombined,
    Network,
    Sun,
    Moon,
    Menu,
    X,
  } from "@lucide/svelte";
  import Button from "$lib/components/ui/button/button.svelte";
  let { children } = $props();
  const nav = [
    { url: "/", name: "Обзор", icon: LayoutDashboard },
    { url: "/servers", name: "Серверы", icon: Server },
    { url: "/datacenters", name: "Дата-центры", icon: Building2 },
    { url: "/incidents", name: "Инциденты", icon: TriangleAlert },
    { url: "/analytics", name: "Аналитика", icon: ChartNoAxesCombined },
    { url: "/infrastructure", name: "Инфраструктура", icon: Network },
  ];
  let theme = $state("dark"),
    open = $state(false),
    live = $state(false),
    toast = $state("");
  const current = $derived(
    nav.find((n) =>
      n.url === "/"
        ? page.url.pathname === "/"
        : page.url.pathname.startsWith(n.url),
    )?.name ?? "Обзор",
  );
  function changeTheme() {
    theme = theme === "dark" ? "light" : "dark";
    localStorage.setItem("cloud-theme", theme);
    document.documentElement.dataset.theme = theme;
  }
  onMount(() => {
    theme = document.documentElement.dataset.theme === "light" ? "light" : "dark";
    document.documentElement.dataset.theme = theme;
    let closed = false,
      socket: WebSocket,
      retry: ReturnType<typeof setTimeout>,
      clear: ReturnType<typeof setTimeout>,
      last: string | undefined,
      delay = 1000;
    async function refresh() {
      await invalidate("cloud:live");
    }
    function connect() {
      socket = new WebSocket(
        (location.protocol === "https:" ? "wss://" : "ws://") +
          location.hostname +
          ":13001/ws",
      );
      socket.onopen = () => {
        live = true;
        delay = 1000;
        void refresh();
      };
      socket.onmessage = (e) => {
        const m = JSON.parse(e.data);
        if (m.type !== "update") return;
        if (last !== undefined && m.incidentId && m.incidentId !== last) {
          toast = "Обнаружен новый инцидент";
          clearTimeout(clear);
          clear = setTimeout(() => (toast = ""), 5500);
        }
        last = m.incidentId;
        void refresh();
      };
      socket.onclose = () => {
        live = false;
        if (!closed) {
          retry = setTimeout(connect, delay);
          delay = Math.min(15000, delay * 2);
        }
      };
    }
    connect();
    return () => {
      closed = true;
      clearTimeout(retry);
      clearTimeout(clear);
      socket?.close();
    };
  });
</script>

<svelte:window onkeydown={(event) => { if (event.key === "Escape" && open) { open = false; document.getElementById("menu-toggle")?.focus(); } }} />
<header class="masthead">
  <div class="mast-inner">
    <a class="brand" href="/" onclick={() => (open = false)}>
      <img src="/mordwolke.webp" alt="" width="40" height="40" />
      <span>MordWolke</span>
    </a>
    <nav id="primary-nav" class:open aria-label="Основная навигация">
      {#each nav as n}
        <a aria-current={current === n.name ? "page" : undefined} href={n.url} onclick={() => (open = false)}>
          <n.icon size={15} aria-hidden="true" />{n.name}
        </a>
      {/each}
    </nav>
    <div class="actions">
      <span class:online={live} class="connection" title="Соединение с панелью по WebSocket">
        <i></i>{live ? "В эфире" : "Подключение"}
      </span>
      <Button variant="ghost" size="icon" aria-label="Переключить тему" onclick={changeTheme}>
        {#if theme === "light"}<Moon size={17} />{:else}<Sun size={17} />{/if}
      </Button>
      <button class="mobile" id="menu-toggle" aria-label="Меню" aria-expanded={open} aria-controls="primary-nav" onclick={() => (open = !open)}>
        {#if open}<X size={19} />{:else}<Menu size={19} />{/if}
      </button>
    </div>
  </div>
</header>
{#if navigating.to}<div class="loading" role="progressbar" aria-label="Загрузка"></div>{/if}
<main>
  {#if navigating.to && navigating.to.url.pathname !== page.url.pathname}
    <div class="skeleton" aria-label="Загрузка страницы"><i></i><i></i><i></i></div>
  {:else}
    {@render children()}
  {/if}
</main>
{#if toast}<div class="toast" role="status">
  <TriangleAlert size={18} /><a href="/incidents">{toast}</a>
</div>{/if}
