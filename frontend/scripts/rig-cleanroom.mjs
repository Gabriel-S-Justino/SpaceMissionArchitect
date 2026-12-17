/** Adds a skin to Mint's static CC0 cleanroom GLB. Run with SOURCE.glb DESTINATION.glb. */
import { readFileSync, writeFileSync } from 'node:fs';

const [, , source, destination, profile = 'cleanroom'] = process.argv;
const file = readFileSync(source);
if (file.toString('ascii', 0, 4) !== 'glTF') throw new Error('Expected a binary glTF');
const jsonBytes = file.readUInt32LE(12);
const model = JSON.parse(file.toString('utf8', 20, 20 + jsonBytes));
const geometry = model.meshes[0].primitives[0];
const positions = model.accessors[geometry.attributes.POSITION];
const positionView = model.bufferViews[positions.bufferView];
const data = file.subarray(28 + jsonBytes, 28 + jsonBytes + model.buffers[0].byteLength);
const floor = positions.min[1];
const arms = {
  cleanroom: [[0.193, 0.563, -0.053], [0.27, 0.317, -0.057], [0.303, 0.064, 0.028], [0.314, -0.119, 0.052]],
  factory: [[0.21, 0.575, -0.055], [0.31, 0.323, -0.067], [0.373, 0.061, -0.034], [0.382, -0.16, -0.012]],
  mechanic: [[0.175, 0.51, -0.041], [0.258, 0.294, -0.068], [0.277, 0.061, -0.034], [0.292, -0.105, 0.002]],
};
const bones = [];
const add = (name, x, y, z, parent = null) => {
  bones.push({ name, position: [x, y - floor, z], parent });
  return bones.length - 1;
};
const pelvis = add('pelvis', 0, 0.015, -0.035);
const spine = add('spine', 0, 0.22, -0.035, pelvis);
const neck = add('neck', 0, 0.633, -0.018, spine);
const head = add('head', 0, 0.705, 0, neck);
const segments = [
  [pelvis, spine], [spine, neck], [neck, head],
  [head, add('head-tip', 0, 0.96, 0, head)],
];
for (const side of [-1, 1]) {
  const suffix = side < 0 ? 'R' : 'L';
  const coordinates = profile === 'mechanic' && side === 1
    ? [[0.168, 0.515, -0.043], [0.331, 0.315, -0.123], [0.238, 0.167, 0.001], [0.182, 0.141, 0.079]]
    : arms[profile];
  const armJoint = (label, index, parent) => {
    const [x, y, z] = coordinates[index];
    return add(label + suffix, side * x, y, z, parent);
  };
  const shoulder = armJoint('shoulder', 0, spine);
  const elbow = armJoint('elbow', 1, shoulder);
  const wrist = armJoint('wrist', 2, elbow);
  const fingers = armJoint('fingers', 3, wrist);
  const hip = add('hip' + suffix, side * 0.119, -0.034, -0.044, pelvis);
  const knee = add('knee' + suffix, side * 0.126, -0.454, -0.033, hip);
  const ankle = add('ankle' + suffix, side * 0.136, -0.817, -0.047, knee);
  const toe = add('toe' + suffix, side * 0.15, -0.921, 0.128, ankle);
  segments.push([shoulder, elbow], [elbow, wrist], [wrist, fingers], [hip, knee], [knee, ankle], [ankle, toe]);
}

const binary = Buffer.from(data);
const joints = Buffer.alloc(positions.count * 4);
const weights = Buffer.alloc(positions.count * 16);
const inverseBind = Buffer.alloc(bones.length * 64);
const distance = (point, start, stop) => {
  const segment = stop.map((v, i) => v - start[i]);
  const delta = point.map((v, i) => v - start[i]);
  const u = Math.max(0, Math.min(1, segment.reduce((sum, v, i) => sum + v * delta[i], 0) / segment.reduce((sum, v) => sum + v ** 2, 0)));
  return Math.hypot(...delta.map((v, i) => v - segment[i] * u));
};
for (let i = 0; i < positions.count; i++) {
  const start = (positionView.byteOffset ?? 0) + (positions.byteOffset ?? 0) + i * (positionView.byteStride ?? 12);
  const vertex = [binary.readFloatLE(start), binary.readFloatLE(start + 4) - floor, binary.readFloatLE(start + 8)];
  binary.writeFloatLE(vertex[1], start + 4);
  const candidates = segments.map(([j, tip]) => ({
    j, weight: (0.032 + distance(vertex, bones[j].position, bones[tip].position)) ** -5,
  })).sort((a, b) => b.weight - a.weight).slice(0, 4);
  const total = candidates.reduce((sum, c) => sum + c.weight, 0);
  candidates.forEach(({ j, weight }, index) => {
    joints[i * 4 + index] = j;
    weights.writeFloatLE(weight / total, i * 16 + index * 4);
  });
}
positions.min[1] = 0;
positions.max[1] -= floor;

const firstBone = model.nodes.length;
for (const bone of bones) {
  const parentPosition = bone.parent === null ? [0, 0, 0] : bones[bone.parent].position;
  model.nodes.push({
    name: bone.name,
    translation: bone.position.map((p, i) => p - parentPosition[i]),
    children: bones.flatMap((b, i) => b.parent === model.nodes.length - firstBone ? [firstBone + i] : []),
  });
}
for (let i = 0; i < bones.length; i++) {
  const [x, y, z] = bones[i].position;
  [1,0,0,0, 0,1,0,0, 0,0,1,0, -x,-y,-z,1].forEach((v, j) => inverseBind.writeFloatLE(v, i * 64 + j * 4));
}

const chunks = [binary];
function accessor(bytes, componentType, count, type) {
  const byteOffset = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const bufferView = model.bufferViews.length;
  model.bufferViews.push({ buffer: 0, byteOffset, byteLength: bytes.length });
  chunks.push(bytes);
  return model.accessors.push({ bufferView, componentType, count, type }) - 1;
}
geometry.attributes.JOINTS_0 = accessor(joints, 5121, positions.count, 'VEC4');
geometry.attributes.WEIGHTS_0 = accessor(weights, 5126, positions.count, 'VEC4');
const bindAccessor = accessor(inverseBind, 5126, bones.length, 'MAT4');
model.skins = [{ skeleton: firstBone, joints: bones.map((_, i) => firstBone + i), inverseBindMatrices: bindAccessor }];
model.nodes[0].skin = 0;
model.scenes[model.scene ?? 0].nodes.push(firstBone);
const body = Buffer.concat(chunks);
model.buffers[0].byteLength = body.length;
const metadata = JSON.stringify(model);
const json = Buffer.from(metadata + ' '.repeat((4 - Buffer.byteLength(metadata) % 4) % 4));
const header = Buffer.alloc(20);
header.write('glTF'); header.writeUInt32LE(2, 4); header.writeUInt32LE(28 + json.length + body.length, 8);
header.writeUInt32LE(json.length, 12); header.write('JSON', 16);
const binHeader = Buffer.alloc(8);
binHeader.writeUInt32LE(body.length); binHeader.write('BIN\0', 4);
writeFileSync(destination, Buffer.concat([header, json, binHeader, body]));
