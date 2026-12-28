<script setup lang="ts">
import { computed } from 'vue';

import type { InformationChain } from '../services/informationChain.service';
import InformationChainBranch from './InformationChainBranch.vue';

// The chain(s) of one piece of information, with its problems
const props = defineProps<{
    chain: InformationChain;
}>();

// Problems that belong to the information as a whole, or to a step that is not part of any chain
const groupProblems = computed(() => {
    const shownStepKeys = new Set(
        props.chain.chains.flatMap(chain => chain.steps.flatMap(step => step.problems.map(problem => problem.stepKey)))
    );
    return props.chain.problems.filter(problem => !problem.stepKey || !shownStepKeys.has(problem.stepKey));
});
</script>

<template>
    <div
        v-for="(problem, problemIndex) in groupProblems"
        :key="problemIndex"
        class="group-problem"
        :class="problem.severity"
    >
        <i :class="problem.severity === 'error' ? 'pi pi-times-circle' : 'pi pi-exclamation-triangle'" />
        {{ problem.text }}
    </div>

    <div
        v-if="!chain.chains.length"
        class="empty-row"
    >
        Not in any resource yet
        <template v-if="chain.containingObjectNames.length">
            · part of {{ chain.containingObjectNames.join(', ') }}
        </template>
    </div>

    <div
        v-for="(branch, branchIndex) in chain.branches"
        :key="branchIndex"
        class="chain"
    >
        <InformationChainBranch :branch="branch" />
    </div>
</template>

<style scoped>
.group-problem {
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 1px 0 1px 10px;
    font-size: 11px;
}

.group-problem .pi {
    font-size: 10px;
}

.group-problem.error {
    color: #b91c1c;
}

.group-problem.warning {
    color: #b45309;
}

/* A step cannot wrap below the one before it without losing the rows of a split, so a long chain scrolls */
.chain {
    padding: 3px 0 3px 10px;
    overflow-x: auto;
}

.empty-row {
    padding: 4px 0 4px 10px;
    color: var(--p-text-muted-color);
    font-size: 11px;
    font-style: italic;
}
</style>
