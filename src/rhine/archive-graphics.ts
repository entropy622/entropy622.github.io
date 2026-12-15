// Loaded only when the visitor requests 3D content.
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { SSAOPass } from "three/addons/postprocessing/SSAOPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { BokehPass } from "three/addons/postprocessing/BokehPass.js";
import { SMAAPass } from "three/addons/postprocessing/SMAAPass.js";
import type { RenderQuality } from "./render-quality";

export { WebGLRenderer } from "three";
export { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
export { createArchiveLighting } from "./archive-lighting";
export { CardAppearance } from "./appearance";
export { ModelViewer } from "./model-viewer";
export { applyTextureQuality, resizeQuality } from "./quality-renderer";

// The cassette pulled out of the rack always uses the GLB. For the background
// only its outline, front sheet, inset and one exposed screw are discernible.
export function rackGeometry(name: string, geometry: THREE.BufferGeometry) {
  if (name === "Titanium_Fasteners")
    return new THREE.CylinderGeometry(.065, .065, .025, 8)
      .rotateX(Math.PI / 2).translate(2.38, 3.53, .21);
  geometry.computeBoundingBox();
  const size = geometry.boundingBox!.getSize(new THREE.Vector3());
  const center = geometry.boundingBox!.getCenter(new THREE.Vector3());
  return new THREE.BoxGeometry(size.x, size.y, size.z).translate(center.x, center.y, center.z);
}

export function postprocessing(
  renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera,
  quality: RenderQuality, refined: boolean,
) {
  if (!quality.aoSamples && !quality.depthOfField && quality.antialias === "off") return;
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  let ao: SSAOPass | undefined;
  let bokeh: BokehPass | undefined;
  if (quality.aoSamples) {
    ao = new SSAOPass(scene, camera, 1, 1, quality.aoSamples);
    ao.kernelRadius = refined ? .44 : .38;
    ao.minDistance = .001;
    ao.maxDistance = .09;
    composer.addPass(ao);
  }
  if (quality.depthOfField) {
    bokeh = new BokehPass(scene, camera, { focus: 25, aperture: .0018, maxblur: .011 });
    composer.addPass(bokeh);
  }
  if (quality.antialias === "smaa") composer.addPass(new SMAAPass());
  composer.addPass(new OutputPass());
  return { composer, ao, bokeh, dispose() {
    for (const pass of composer.passes) pass.dispose();
    composer.dispose();
  } };
}
