// The 3D scene's code in two steps. Importing this module downloads three.js, React Three Fiber and the scene without
// running them: require.resolve only makes the scene available in this module's chunks. loadScene() runs it, with
// nothing left to download.
require.resolve("@/app/velodrome-scene");

export const loadScene = () => import("@/app/velodrome-scene");
