import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

const ROOT = `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/field`;
const names = ["Federal", "Volunteer", "FederalRider", "VolunteerRider", "House", "Barn", "Fence", "Carter", "Orchard", "StoneWall"] as const;

export type AssetName = (typeof names)[number];
export interface FieldAssets {
  models: Partial<Record<AssetName, THREE.BufferGeometry>>;
  trees: THREE.Texture[];
  stubble?: THREE.Texture;
  dispose(): void;
}

// The Blender export contains one local-space mesh per object. Preserve the
// indexed geometry and vertex pigments, then instance it in the field.
export async function parseModels(data: ArrayBuffer): Promise<FieldAssets["models"]> {
  const { scene } = await new GLTFLoader().parseAsync(data, "");
  const models: FieldAssets["models"] = {};
  const materials = new Set<THREE.Material>();
  scene.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    const name = names.find((key) => key === node.name);
    if (name && node.geometry.hasAttribute("color")) {
      models[name] = node.geometry;
    } else {
      node.geometry.dispose();
    }
    for (const material of [node.material].flat()) materials.add(material);
  });
  for (const material of materials) material.dispose();
  return models;
}

export async function loadFieldAssets(signal: AbortSignal): Promise<FieldAssets> {
  const textures = new THREE.TextureLoader();
  const loadModels = async () => {
    const response = await fetch(`${ROOT}/franklin.glb`, { signal });
    if (!response.ok) throw new Error(`Field models returned ${response.status}`);
    return parseModels(await response.arrayBuffer());
  };
  // Keep an older cached export or a missing texture from blocking the map.
  const [models, stubble, ...canopies] = await Promise.all([
    loadModels().catch(() => ({} as FieldAssets["models"])),
    textures.loadAsync(`${ROOT}/stubble.webp`).catch(() => undefined),
    ...[0, 1, 2].map((i) => textures.loadAsync(`${ROOT}/tree-${i}.webp`).catch(() => null)),
  ] as const);
  const trees = canopies.filter((t) => t !== null);
  if (stubble) stubble.colorSpace = THREE.SRGBColorSpace;
  for (const map of trees) {
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 2;
  }
  return {
    models, trees, stubble,
    dispose() {
      for (const geometry of Object.values(models)) geometry.dispose();
      for (const map of trees) map.dispose();
      stubble?.dispose();
    },
  };
}
