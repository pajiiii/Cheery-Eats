<script setup>
import { ref, useId, watch } from 'vue';

defineProps({ label: { type: String, required: true } });

const id = useId();
const trigger = ref(null);
const popover = ref(null);
const open = ref(false);
let hideTimer;
let activated = false;

function show() {
  clearTimeout(hideTimer);
  open.value = true;
}

function close() {
  clearTimeout(hideTimer);
  activated = false;
  open.value = false;
}

function toggle() {
  // A pointer may already have opened the hint through hover or focus.
  if (activated) return close();
  activated = true;
  show();
}

function leave(event) {
  // Touch generates pointerleave on release. Allow a mouse to cross the gap.
  if (event.pointerType === 'mouse') hideTimer = setTimeout(close, 130);
}

function position() {
  const button = trigger.value.getBoundingClientRect();
  const tip = popover.value;
  const edge = 10;
  const gap = 6;
  const viewport = window.visualViewport;
  const x = viewport?.offsetLeft ?? 0;
  const y = viewport?.offsetTop ?? 0;
  const right = x + (viewport?.width ?? document.documentElement.clientWidth);
  const bottom = y + (viewport?.height ?? window.innerHeight);
  if (button.bottom <= y || button.top >= bottom || button.right <= x || button.left >= right) {
    return close();
  }
  const center = button.left + button.width / 2;
  const left = Math.max(x + edge, Math.min(center - tip.offsetWidth / 2, right - edge - tip.offsetWidth));
  const above = button.top - y >= tip.offsetHeight + gap + edge;
  const top = above ? button.top - gap - tip.offsetHeight : button.bottom + gap;
  tip.style.left = left + 'px';
  tip.style.top = Math.max(y + edge, Math.min(top, bottom - edge - tip.offsetHeight)) + 'px';
  tip.style.setProperty('--arrow', (center - left) + 'px');
  tip.dataset.side = above ? 'top' : 'bottom';
}

function outside(event) {
  if (!trigger.value.contains(event.target) && !popover.value.contains(event.target)) close();
}

function escape(event) {
  if (event.key === 'Escape') close();
}

watch(open, (visible, _, cleanup) => {
  if (!visible) return;
  position();
  const resize = new ResizeObserver(position);
  resize.observe(document.body);
  resize.observe(popover.value);
  const listeners = new AbortController();
  const { signal } = listeners;
  window.addEventListener('scroll', position, { capture: true, signal });
  window.addEventListener('resize', position, { signal });
  window.visualViewport?.addEventListener('resize', position, { signal });
  window.visualViewport?.addEventListener('scroll', position, { signal });
  document.addEventListener('pointerdown', outside, { capture: true, signal });
  document.addEventListener('keydown', escape, { signal });
  cleanup(() => {
    clearTimeout(hideTimer);
    resize.disconnect();
    listeners.abort();
  });
}, { flush: 'post' });
</script>

<template>
  <button ref="trigger" type="button" class="help-tip"
    :aria-label="label + '说明'" :aria-describedby="open ? id : undefined"
    @pointerenter="$event.pointerType === 'mouse' && show()" @pointerleave="leave"
    @focus="show" @blur="close" @click.stop.prevent="toggle">
    <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor"
      stroke-width="1.55" stroke-linecap="round" aria-hidden="true">
      <circle cx="10" cy="10" r="8.2" />
      <path d="M7.7 7.6a2.4 2.4 0 1 1 3.5 2.2c-.8.4-1.2.9-1.2 1.7M10 14v.1" />
    </svg>
  </button>
  <Teleport to="body">
    <div v-if="open" :id="id" ref="popover" role="tooltip" class="help-popover"
      @pointerenter="show" @pointerleave="leave">
      <slot />
    </div>
  </Teleport>
</template>

<style scoped>
button.help-tip {
  display: inline-grid;
  place-items: center;
  flex: none;
  vertical-align: middle;
  width: 26px;
  height: 26px;
  min-height: 26px;
  padding: 0;
  margin: 0;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: #9a561f;
  cursor: help;
}
.help-tip:is(:hover, :focus-visible, [aria-describedby]) { color: var(--deep); background: #ffe4a4; }
.help-popover {
  position: fixed;
  z-index: 1000;
  width: max-content;
  max-width: min(276px, calc(100vw - 20px));
  box-sizing: border-box;
  background: #79191a;
  color: #fffaeb;
  font-size: 14px;
  line-height: 1.65;
  overflow-wrap: anywhere;
  padding: 10px 14px;
  border-radius: 10px;
  box-shadow: 0 0 0 1px #e1a648, 0 6px 22px #52100730;
}
.help-popover::after {
  content: '';
  position: absolute;
  left: clamp(13px, var(--arrow), 100% - 13px);
  bottom: -4px;
  width: 9px;
  height: 9px;
  transform: translateX(-50%) rotate(45deg);
  background: inherit;
}
.help-popover[data-side="bottom"]::after { top: -4px; }
</style>
