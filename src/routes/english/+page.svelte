<script lang="ts">
  import { goto } from "$app/navigation";
  import { onMount } from "svelte";

  onMount(() => {
    void goto("/practice?kind=dictation&subject=english", {
      replaceState: true
    });
  });
</script>

<section class="route-loading" aria-live="polite">
  <p>正在进入英语单词听写…</p>
</section>

<style>
  .route-loading {
    display: grid;
    min-height: 60dvh;
    place-items: center;
    color: var(--ink-soft);
  }
</style>
