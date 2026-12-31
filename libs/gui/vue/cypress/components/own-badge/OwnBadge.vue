<script setup lang="ts">
import type { DisplayWidget, WithWidget } from '@golemui/core';
import { BADGE_CLASS } from '@golemui/ui-testing/app-features';
import { useDisplayWidget } from '@golemui/vue';

/** The own widget of a host in the tests of a running app: a text in a `span`. */
const props = defineProps<WithWidget>();
const { templateData } = useDisplayWidget<{ text: string }>(props.widget as DisplayWidget<string>);
</script>

<template>
  <span :class="BADGE_CLASS">{{ templateData.text }}</span>
</template>
