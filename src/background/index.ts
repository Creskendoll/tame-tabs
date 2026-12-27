import { registerLifecycleListeners } from './lifecycle';
import { registerRouter } from './router';

registerLifecycleListeners();
registerRouter();

console.log('Tame Tabs background service worker started.');
