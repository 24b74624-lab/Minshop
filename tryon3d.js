import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js";
import { GLTFLoader } from "https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/loaders/GLTFLoader.js";

(() => {
  const mount = document.getElementById("tryon3d");
  if (!mount) return;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#211923");
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
  camera.position.set(0, 1.35, 5.0);

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.7));
  renderer.shadowMap.enabled = true;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  mount.appendChild(renderer.domElement);

  scene.add(new THREE.HemisphereLight(0xfff1e8, 0x59445a, 2.1));
  const key = new THREE.DirectionalLight(0xffeadc, 2.7);
  key.position.set(3, 5, 4);
  key.castShadow = true;
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xeaa2c2, 1.25);
  fill.position.set(-4, 2, 1);
  scene.add(fill);
  const rim = new THREE.DirectionalLight(0xc8d9ff, 1.35);
  rim.position.set(0, 3, -4);
  scene.add(rim);

  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(2.1, 64),
    new THREE.MeshStandardMaterial({ color: 0x382a3a, roughness: .9 })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -1.25;
  floor.receiveShadow = true;
  scene.add(floor);

  const turntable = new THREE.Group();
  scene.add(turntable);
  const avatar = new THREE.Group();
  turntable.add(avatar);
  const outfit = new THREE.Group();
  avatar.add(outfit);

  const status = document.createElement("div");
  status.className = "tryon-model-status";
  status.textContent = "3D модель жүктелуде…";
  mount.appendChild(status);

  const material = (color, roughness = .62, metalness = 0) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness, side: THREE.DoubleSide });

  // Remote CC0 GLB model. If the remote host is unavailable, a local file can be
  // placed at assets/models/woman-base-character.glb without changing this code.
  const MODEL_URLS = [
    (window.MINISHOP_BASE || "") + "/assets/3d/woman-base-character.glb",
    "https://grab3d.com/dl/woman-base-character/woman-base-character.glb"
  ];

  let loadedHuman = false;
  const loader = new GLTFLoader();

  function fitModel(model) {
    const box = new THREE.Box3().setFromObject(model);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);
    const targetHeight = 2.62;
    const scale = targetHeight / Math.max(size.y, 0.001);
    model.scale.setScalar(scale);
    model.position.set(-center.x * scale, -1.18 - box.min.y * scale, -center.z * scale);
    model.traverse((obj) => {
      if (obj.isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
        if (obj.material) {
          obj.material.needsUpdate = true;
          if ("roughness" in obj.material) obj.material.roughness = Math.max(.48, obj.material.roughness || .6);
        }
      }
    });
    avatar.add(model);
    loadedHuman = true;
    status.textContent = "REALISTIC 3D MODEL · CC0";
    status.classList.add("is-ready");
    // The source base mesh already includes a neutral top and shorts. The selected
    // outfit layers are added over that base in the fitting-room preview.
    rebuildOutfit();
  }

  function loadModel(index = 0) {
    if (index >= MODEL_URLS.length) {
      status.textContent = "3D модель жүктелмеді · Интернетті тексеріңіз";
      status.classList.add("is-error");
      return;
    }
    loader.load(
      MODEL_URLS[index],
      (gltf) => fitModel(gltf.scene),
      undefined,
      () => loadModel(index + 1)
    );
  }

  let topType = "tee";
  let bottomType = "pants";
  let color = "#e9d7ca";

  function clearGroup(group) {
    while (group.children.length) {
      const object = group.children[group.children.length - 1];
      group.remove(object);
      object.geometry?.dispose();
      if (Array.isArray(object.material)) object.material.forEach((m) => m.dispose());
      else object.material?.dispose();
    }
  }

  // Fitted garment shells built as smooth 3D surfaces. They sit over the
  // realistic body mesh and respond to the clothing selectors.
  function ringShell(radiusX, radiusZ, yTop, yBottom, segments = 40, taper = 1) {
    const positions = [];
    const indices = [];
    const rings = 12;
    for (let j = 0; j <= rings; j++) {
      const t = j / rings;
      const y = yTop + (yBottom - yTop) * t;
      const flare = 1 + (taper - 1) * t;
      for (let i = 0; i <= segments; i++) {
        const a = (i / segments) * Math.PI * 2;
        positions.push(Math.cos(a) * radiusX * flare, y, Math.sin(a) * radiusZ * flare);
      }
    }
    for (let j = 0; j < rings; j++) {
      for (let i = 0; i < segments; i++) {
        const a = j * (segments + 1) + i;
        const b = a + segments + 1;
        indices.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return geometry;
  }

  function addGarment(geometry, mat, position = [0, 0, 0]) {
    const mesh = new THREE.Mesh(geometry, mat);
    mesh.position.set(...position);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    outfit.add(mesh);
    return mesh;
  }

  function rebuildOutfit() {
    clearGroup(outfit);
    const fabric = material(color, .72);
    const accent = material("#f5e8e0", .55);
    const seam = material("#4b3b48", .82);

    // Torso clothing: fitted curved shell, longer for hoodie/jacket.
    const topLength = topType === "hoodie" || topType === "jacket" ? .83 : .72;
    const torso = addGarment(
      ringShell(.265, .165, 1.02, .99 - topLength, 48, .78),
      fabric
    );
    torso.position.z = .012;

    // Sleeves, shaped as tapered tubes aligned diagonally down from shoulders.
    const sleeveLength = topType === "tee" ? .26 : .53;
    [-1, 1].forEach((side) => {
      const sleeve = new THREE.Mesh(
        new THREE.CylinderGeometry(.105, .082, sleeveLength, 24, 1, true),
        fabric
      );
      sleeve.position.set(side * .31, .79 - sleeveLength * .22, .015);
      sleeve.rotation.z = side * -.23;
      sleeve.castShadow = true;
      outfit.add(sleeve);
    });

    if (topType === "jacket" || topType === "blouse") {
      const opening = new THREE.Mesh(new THREE.BoxGeometry(.012, .48, .012), accent);
      opening.position.set(0, .73, .18);
      outfit.add(opening);
      [-1, 1].forEach((side) => {
        const lapel = new THREE.Mesh(new THREE.BufferGeometry(), accent);
        const shape = new THREE.Shape();
        shape.moveTo(0, 0);
        shape.lineTo(.12, -.02);
        shape.lineTo(.045, -.22);
        shape.lineTo(-.015, -.14);
        shape.closePath();
        lapel.geometry = new THREE.ShapeGeometry(shape);
        lapel.position.set(side * .025, 1.01, .18);
        lapel.scale.set(side, 1, 1);
        outfit.add(lapel);
      });
    }
    if (topType === "hoodie") {
      const hood = new THREE.Mesh(new THREE.TorusGeometry(.115, .045, 12, 32, Math.PI), fabric);
      hood.position.set(0, 1.04, -.09);
      hood.rotation.x = Math.PI / 2;
      outfit.add(hood);
      const pocket = new THREE.Mesh(new THREE.BoxGeometry(.24, .13, .025), fabric);
      pocket.position.set(0, .49, .16);
      outfit.add(pocket);
    }

    // Lower clothing shells. Pants have two tapered leg tubes; skirt flares.
    if (bottomType === "skirt") {
      addGarment(ringShell(.205, .145, .24, -.56, 48, 1.75), fabric, [0, 0, .015]);
      const waist = new THREE.Mesh(new THREE.TorusGeometry(.205, .018, 8, 40), accent);
      waist.position.set(0, .24, .015);
      outfit.add(waist);
    } else if (bottomType === "shorts") {
      addGarment(ringShell(.215, .15, .22, -.12, 40, .95), fabric, [0, 0, .015]);
      [-1, 1].forEach((side) => {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(.105, .11, .22, 28, 1, true), fabric);
        leg.position.set(side * .115, -.16, .015);
        outfit.add(leg);
      });
    } else {
      [-1, 1].forEach((side) => {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(.12, .095, .91, 32, 1, true), fabric);
        leg.position.set(side * .125, -.27, .015);
        leg.castShadow = true;
        outfit.add(leg);
      });
      const waistband = new THREE.Mesh(new THREE.TorusGeometry(.205, .018, 8, 40), accent);
      waistband.position.set(0, .22, .015);
      outfit.add(waistband);
    }

    // Small seams give the outfit a more finished fashion-preview look.
    if (topType !== "tee") {
      const seamLine = new THREE.Mesh(new THREE.BoxGeometry(.008, .45, .008), seam);
      seamLine.position.set(.135, .73, .17);
      outfit.add(seamLine);
    }
  }

  const presets = {
    casual: ["tee", "pants", "#e9d7ca"],
    oldmoney: ["blouse", "pants", "#e9d7ca"],
    street: ["hoodie", "shorts", "#25202b"],
    sport: ["tee", "shorts", "#8296ad"],
    elegant: ["blouse", "skirt", "#c76b91"]
  };

  function updatePrice() {
    const topPrices = { tee: 7990, hoodie: 14990, blouse: 12990, jacket: 19990 };
    const bottomPrices = { pants: 15990, skirt: 11990, shorts: 8990 };
    const target = document.getElementById("tryonPrice");
    if (target) target.textContent = new Intl.NumberFormat("kk-KZ").format(
      (topPrices[topType] || 0) + (bottomPrices[bottomType] || 0)
    ) + " ₸";
  }

  function selectButtons(id, dataKey, value) {
    document.querySelectorAll(`#${id} button`).forEach((button) => {
      button.classList.toggle("selected", button.dataset[dataKey] === value);
    });
  }

  document.getElementById("topOptions")?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-top]");
    if (!button) return;
    topType = button.dataset.top;
    selectButtons("topOptions", "top", topType);
    rebuildOutfit();
    updatePrice();
  });

  document.getElementById("bottomOptions")?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-bottom]");
    if (!button) return;
    bottomType = button.dataset.bottom;
    selectButtons("bottomOptions", "bottom", bottomType);
    rebuildOutfit();
    updatePrice();
  });

  document.getElementById("colorOptions")?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-color]");
    if (!button) return;
    color = button.dataset.color;
    selectButtons("colorOptions", "color", color);
    rebuildOutfit();
  });

  document.getElementById("tryonStyle")?.addEventListener("change", (event) => {
    [topType, bottomType, color] = presets[event.target.value] || presets.casual;
    selectButtons("topOptions", "top", topType);
    selectButtons("bottomOptions", "bottom", bottomType);
    selectButtons("colorOptions", "color", color);
    rebuildOutfit();
    updatePrice();
  });

  document.getElementById("tryonAdd")?.addEventListener("click", () => {
    const catalog = window.MINISHOP_CATALOG || [];
    const apparel = catalog.filter((product) => String(product.category || "").toLowerCase().includes("киім"));
    if (!apparel.length) {
      window.toast?.("Каталогта киім тауарлары жоқ. Алдымен Admin бөлімінен киім қосыңыз.");
      return;
    }
    const topWords = { tee: ["футболка", "tee"], hoodie: ["худи", "hoodie"], blouse: ["блуза", "blouse"], jacket: ["жакет", "jacket"] }[topType];
    const bottomWords = { pants: ["шалбар", "pants"], skirt: ["белдемше", "юбка", "skirt"], shorts: ["шорты", "shorts"] }[bottomType];
    const topItem = apparel.find((p) => topWords.some((word) => String(p.name).toLowerCase().includes(word)));
    const bottomItem = apparel.find((p) => p.id !== topItem?.id && bottomWords.some((word) => String(p.name).toLowerCase().includes(word)));
    if (!topItem || !bottomItem) {
      window.toast?.("Бұл образға сәйкес екі тауар каталогта жоқ. Admin бөлімінен үстіңгі және төменгі киімді қосыңыз.");
      return;
    }
    if (typeof window.minishopAddToCart !== "function") {
      window.toast?.("Себет модулі дайын емес. Бетті жаңартыңыз.");
      return;
    }
    window.minishopAddToCart(Number(topItem.id));
    window.minishopAddToCart(Number(bottomItem.id));
    window.toast?.("Образдағы екі киім де себетке қосылды!");
  });

  // Drag to rotate the model with mouse or touch.
  let dragging = false;
  let lastX = 0;
  let rotation = 0;
  renderer.domElement.addEventListener("pointerdown", (event) => {
    dragging = true;
    lastX = event.clientX;
    renderer.domElement.setPointerCapture(event.pointerId);
  });
  renderer.domElement.addEventListener("pointermove", (event) => {
    if (!dragging) return;
    rotation += (event.clientX - lastX) * .009;
    lastX = event.clientX;
    turntable.rotation.y = rotation;
  });
  ["pointerup", "pointercancel", "lostpointercapture"].forEach((name) =>
    renderer.domElement.addEventListener(name, () => { dragging = false; })
  );

  function resize() {
    const width = mount.clientWidth || 500;
    const height = mount.clientHeight || 480;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }
  if ("ResizeObserver" in window) new ResizeObserver(resize).observe(mount);
  window.addEventListener("resize", resize);
  resize();

  function animate() {
    requestAnimationFrame(animate);
    renderer.render(scene, camera);
  }
  animate();
  updatePrice();
  loadModel();
})();
