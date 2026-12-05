import { Color, DoubleSide, Mesh, PlaneGeometry, ShaderMaterial, type Box3 } from 'three';

export class GroundGrid extends Mesh<PlaneGeometry, ShaderMaterial> {
  constructor() {
    super(new PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new ShaderMaterial({
      uniforms: {
        fadeHorizon: { value: 1 },
        fadeDistance: { value: 96 },
        ink: { value: new Color('#344038') },
        xAxis: { value: new Color('#bc5757') },
        yAxis: { value: new Color('#488659') },
      },
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      toneMapped: false,
      vertexShader: `
        varying vec2 ground;
        varying vec2 gridPosition;
        void main() {
          vec4 world = modelMatrix * vec4(position, 1.0);
          ground = world.xz;
          gridPosition = position.xz;
          gl_Position = projectionMatrix * viewMatrix * world;
        }`,
      fragmentShader: `
        varying vec2 ground;
        varying vec2 gridPosition;
        uniform float fadeHorizon;
        uniform float fadeDistance;
        uniform vec3 ink;
        uniform vec3 xAxis;
        uniform vec3 yAxis;

        float gridLine(vec2 position, vec2 footprint, float spacing) {
          vec2 distanceToLine = abs(fract(position / spacing + .5) - .5) * spacing;
          vec2 width = clamp(footprint, vec2(.00001), vec2(spacing * .45));
          vec2 lines = 1.0 - smoothstep(width * .25, width * 1.25, distanceToLine);
          float fade = 1.0 - smoothstep(spacing * .08, spacing * .40, max(footprint.x, footprint.y));
          return max(lines.x, lines.y) * fade;
        }

        void main() {
          vec2 footprint = fwidth(ground);
          float lines = max(gridLine(ground, footprint, .1) * .14, gridLine(ground, footprint, 1.0) * .29);
          lines = max(lines, gridLine(ground, footprint, 10.0) * .40);
          vec2 axisWidth = clamp(footprint, vec2(.00001), vec2(.25));
          vec2 axis = 1.0 - smoothstep(axisWidth * .4, axisWidth * 1.5, abs(ground));
          float strength = max(axis.x, axis.y);
          vec3 axisInk = axis.y >= axis.x ? xAxis : yAxis;
          float distanceFade = 1.0 - smoothstep(fadeDistance * .28, fadeDistance * .86, distance(ground, cameraPosition.xz));
          float edgeFade = 1.0 - smoothstep(.70, .98, max(abs(gridPosition.x), abs(gridPosition.y)));
          float fade = mix(1.0, distanceFade * edgeFade, fadeHorizon);
          gl_FragColor = vec4(mix(ink, axisInk, strength), max(lines, strength * .78) * fade);
          #include <colorspace_fragment>
        }`,
    }));
    this.position.y = -.012;
  }

  fit(bounds: Box3) {
    const size = Math.max(24, bounds.max.x - bounds.min.x, bounds.max.z - bounds.min.z);
    this.position.x = (bounds.max.x + bounds.min.x) / 2;
    this.position.z = (bounds.max.z + bounds.min.z) / 2;
    const radius = size * 4;
    this.scale.set(radius, 1, radius);
    this.material.uniforms.fadeDistance.value = radius;
  }

  setHorizonFade(value: boolean) {
    this.material.uniforms.fadeHorizon.value = Number(value);
  }

  setBackground(color: Color) {
    const luminance = color.r * .2126 + color.g * .7152 + color.b * .0722;
    this.material.uniforms.ink.value.set(luminance < .25 ? '#b6c1bc' : '#344038');
  }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
  }
}
