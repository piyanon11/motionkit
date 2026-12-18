import { defineConfig } from "vite";
export default defineConfig({
  base: "./",
  // Pre-bundle lazy importers so the first import doesn't reload an open project.
  optimizeDeps: {
    include: [
      "@tensorflow-models/mobilenet/dist/imagenet_classes",
      "@tensorflow/tfjs-backend-cpu",
      "@tensorflow/tfjs-core",
      "@tensorflow/tfjs-layers",
      "ag-psd",
      "mediabunny",
      "@mediabunny/aac-encoder",
      "pdfjs-dist",
    ],
  },
});
