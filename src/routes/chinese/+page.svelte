<script lang="ts">
  import { goto } from "$app/navigation";
  import { onMount } from "svelte";

  onMount(() => {
    void goto("/practice?kind=dictation&subject=chinese", {
      replaceState: true
    });
  });
</script>

<section class="route-loading" aria-live="polite">
  <p>正在进入语文词语听写…</p>
</section>

<style>
  .route-loading {
    display: grid;
    min-height: 60dvh;
    place-items: center;
    color: var(--ink-soft);
  }
</style>
