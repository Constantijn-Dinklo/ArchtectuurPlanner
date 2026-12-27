<script setup lang="ts">
    import { vCollapsible } from '../../directives/collapsible';
    import { getWorstSeverity } from '../../services/informationProblems.service';
    import type { ArrowProblem } from '../../types/informationProblem.types';

    import { computed } from 'vue';

    const props = defineProps<{
        problems: ArrowProblem[]
    }>();

    // An error makes the whole card red, like the arrow
    const hasError = computed(() => getWorstSeverity(props.problems) === 'error');
</script>

<!-- The problems with a connection, each with what is affected and how to fix it -->
<template>
    <section v-collapsible
        v-if="problems.length"
        class="detail-section connection-problems"
        :class="{ error: hasError }"
    >
        <div class="detail-section-title problems-title">
            <i :class="hasError ? 'pi pi-times-circle' : 'pi pi-exclamation-triangle'" />
            <span>Problems</span>
            <span class="detail-count problems-count">{{ problems.length }}</span>
        </div>

        <div
            v-for="problem in problems"
            :key="problem.kind"
            class="connection-problem"
            :class="{ error: problem.severity === 'error' }"
        >
            <div class="problem-title">{{ problem.text }}</div>

            <div class="problem-items">
                <span
                    v-for="item in problem.items"
                    :key="item"
                    class="problem-item"
                >
                    {{ item }}
                </span>
            </div>

            <div class="problem-hint">
                <i class="pi pi-wrench" />
                <span>{{ problem.hint }}</span>
            </div>
        </div>
    </section>
</template>

<style scoped>
/* Errors */
.connection-problems.error {
    border-color: #fca5a5;
    background: #fef2f2;
}

.connection-problems.error .problems-title {
    color: #b91c1c;
}

.connection-problems.error .problems-count {
    background: #fee2e2;
    color: #b91c1c;
}

.connection-problem.error .problem-title {
    color: #991b1b;
}

.connection-problem.error .problem-item {
    border-color: #fca5a5;
    color: #991b1b;
}

.connection-problem.error .problem-hint {
    color: #7f1d1d;
}

.connection-problem.error .problem-hint .pi {
    color: #dc2626;
}

.connection-problems {
    border-color: #fcd34d;
    background: #fffbeb;
}

.problems-title {
    color: #b45309;
}

.problems-title .pi {
    font-size: 11px;
}

.problems-count {
    background: #fef3c7;
    color: #b45309;
}

.connection-problem {
    padding: 8px 0;
}

.connection-problem + .connection-problem {
    border-top: 1px dashed #fde68a;
}

.problem-title {
    margin-bottom: 5px;

    color: #92400e;
    font-size: 12px;
    font-weight: 600;
}

.problem-items {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    margin-bottom: 6px;
}

.problem-item {
    padding: 1px 8px;
    border: 1px solid #fcd34d;
    border-radius: 999px;

    background: #ffffff;
    color: #92400e;
    font-size: 11px;
}

.problem-hint {
    display: flex;
    align-items: flex-start;
    gap: 6px;

    color: #78350f;
    font-size: 11px;
    line-height: 1.4;
}

.problem-hint .pi {
    margin-top: 2px;
    color: #d97706;
    font-size: 10px;
}
</style>
