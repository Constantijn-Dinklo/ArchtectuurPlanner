import axios from 'axios';
import { getStoredEnvironmentId } from './environment';

const api = axios.create({
    baseURL: import.meta.env.VITE_API_URL || 'http://localhost:3001',
    withCredentials: true,
    timeout: 5000,
});

// Giving up on a request that changes something does not stop the backend: it looks as if it failed, while it is saved
api.interceptors.request.use((config) => {
    if (config.method !== 'get') config.timeout = 0;
    return config;
});

api.interceptors.request.use((config) => {
    const environmentId = getStoredEnvironmentId();
    if (environmentId) {
        config.headers.set('X-Environment-Id', environmentId);
    }
    return config;
});

export default api;
