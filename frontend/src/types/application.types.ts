import type { CanvasComponentSection } from './component.types';
import type { Node } from '@vue-flow/core';

import type { ApplicationHosting, InformationItem } from "./resource.type";

export const APPLICATION_HOSTINGS: { hosting: ApplicationHosting, label: string }[] = [
    { hosting: 'unknown', label: 'Unknown' },
    { hosting: 'saas', label: 'SaaS' },
    { hosting: 'onPremise', label: 'On-premise' }
];

export function getWebsiteHref(url: string) {
    return /^https?:\/\//i.test(url) ? url : `https://${url}`;
}

export type ApplicationNode = Node<ApplicationNodeData>;

export interface ApplicationNodeData {
    label: string;
    resourceId: string;

    // Only for a SaaS application with a website
    websiteHref?: string;

    // Undefined at the levels of detail that do not show information
    inputs?: InformationItem[];
    outputs?: InformationItem[];

    // Its scripts and endpoints, from the database level on
    components?: CanvasComponentSection[];
}
