import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

interface AtmosphereFxProps {
  blindsOpen: boolean;
  tension: number; // 0..1
}

function createRayShader() {
  return {
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0.14 },
      uColor: { value: new THREE.Color('#86b0f8') },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uOpacity;
      uniform vec3 uColor;
      varying vec2 vUv;
      void main() {
        float vert = smoothstep(0.0, 0.25, vUv.y) * (1.0 - smoothstep(0.35, 1.0, vUv.y));
        float horiz = smoothstep(0.0, 0.2, vUv.x) * (1.0 - smoothstep(0.8, 1.0, vUv.x));
        float slats = 0.65 + 0.35 * sin((vUv.y * 18.0) + uTime * 0.12);
        float alpha = vert * horiz * slats * uOpacity;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
  };
}

export function AtmosphereFx({ blindsOpen, tension }: AtmosphereFxProps) {
  const dustRef = useRef<THREE.Points>(null);
  const rayMat1Ref = useRef<THREE.ShaderMaterial>(null);
  const rayMat2Ref = useRef<THREE.ShaderMaterial>(null);

  const dustGeom = useMemo(() => {
    const count = 240;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 4.2;
      pos[i * 3 + 1] = 0.25 + Math.random() * 2.35;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 4.6;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    return g;
  }, []);

  const rayShader1 = useMemo(() => createRayShader(), []);
  const rayShader2 = useMemo(() => createRayShader(), []);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    if (dustRef.current) {
      dustRef.current.rotation.y += dt * 0.014;
      const attr = dustRef.current.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < attr.count; i++) {
        let y = attr.getY(i) + dt * (0.012 + (i % 5) * 0.004);
        if (y > 2.65) y = 0.2;
        attr.setY(i, y);
      }
      attr.needsUpdate = true;
    }

    const targetOpacity = (blindsOpen ? 0.22 : 0.09) * (1 - tension * 0.35);
    const materials = [rayMat1Ref.current, rayMat2Ref.current];
    for (const mat of materials) {
      if (!mat) continue;
      mat.uniforms.uTime.value = state.clock.elapsedTime;
      mat.uniforms.uOpacity.value = THREE.MathUtils.lerp(
        mat.uniforms.uOpacity.value,
        targetOpacity,
        dt * 3
      );
    }
  });

  return (
    <group>
      {/* Volumetric moonlight shafts slanting diagonally from the right window down across the bed */}
      <mesh position={[1.12, 1.13, -0.18]} rotation={[0, 0.12, -1.06]}>
        <planeGeometry args={[1.05, 2.65]} />
        <shaderMaterial
          ref={rayMat1Ref}
          args={[rayShader1]}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          side={THREE.DoubleSide}
        />
      </mesh>
      <mesh position={[1.05, 1.08, -0.45]} rotation={[0.08, -0.24, -1.02]}>
        <planeGeometry args={[0.95, 2.55]} />
        <shaderMaterial
          ref={rayMat2Ref}
          args={[rayShader2]}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* Suspended bedroom dust motes catching moonlight */}
      <points ref={dustRef} geometry={dustGeom}>
        <pointsMaterial
          color="#c8dcff"
          size={0.018}
          transparent
          opacity={0.42}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </points>
    </group>
  );
}
