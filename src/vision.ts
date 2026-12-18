import * as tf from "@tensorflow/tfjs-core";
import "@tensorflow/tfjs-backend-cpu";
import { loadLayersModel } from "@tensorflow/tfjs-layers";
import { IMAGENET_CLASSES } from "@tensorflow-models/mobilenet/dist/imagenet_classes";
let pending: ReturnType<typeof loadLayersModel> | undefined;
export async function recognize(image: HTMLCanvasElement) {
  await tf.ready();
  const model = await (pending ??= loadLayersModel(
    new URL(import.meta.env.BASE_URL + "mobilenet.json", document.baseURI).href,
  ));
  return tf.tidy(() => {
    const input = tf.expandDims(
      tf.div(
        tf.sub(
          tf.image.resizeBilinear(tf.browser.fromPixels(image), [224, 224]),
          127.5,
        ),
        127.5,
      ),
    );
    const scores = model.predict(input) as tf.Tensor;
    const { indices, values } = tf.topk(scores, 1);
    return {
      name: IMAGENET_CLASSES[indices.dataSync()[0]].split(",")[0],
      score: values.dataSync()[0],
    };
  });
}
