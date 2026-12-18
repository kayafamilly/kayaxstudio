// Paper Shaders (@paper-design/shaders 0.0.84, used by the Store) injects one fixed <style> block.
// The Store CSP allows exactly that text by hash; tests/renderer-csp.test.mjs fails if an update changes it.
export const paperShaderStyle = "'sha256-03H/EKQ3LJuQsQVJzaVxXiTovqZXv4fPdrGh2+TOZOc='";
