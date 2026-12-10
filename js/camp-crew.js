(function () {
  "use strict";

  window.createCampCrew = function (scene, weldPhase, onAssetReady) {
    const cel = document.createElement("canvas");
    cel.width = 224;
    cel.height = 220;
    const ctx = cel.getContext("2d");
    const feetX = 78;
    const feetY = 193;

    const crew = [
      { id: "dante", x: 206, floor: 527, scale: .57, anchor: 60, shoulder: [39, 54], grip: [93, 52],
        station: "arsenal", fixture: [160, 415, "#ecab6c"], pose: gunsmithPose, tool: holdPistol, supportTool: wipe, supportOnTop: true },
      { id: "marcos", x: 1449, floor: 596, scale: .64, anchor: 56, shoulder: [38, 52], grip: [84, 53],
        station: "oficina", fixture: [1536, 464, "#e19c62"], pose: engineerPose, tool: weld },
      { id: "elisa", x: 233, floor: 775, scale: .63, anchor: 62, shoulder: [48, 45], grip: [90, 50],
        station: "enfermaria", fixture: [225, 650, "#ebae76"], pose: chemistPose, tool: pour, supportTool: holdBeaker },
      { id: "julia", x: 1091, floor: 490, scale: .51, anchor: 57, shoulder: [46, 47], grip: [88, 50],
        station: "pesquisa", fixture: [1133, 446, "#a8c4db"], pose: researcherPose, tool: write, supportTool: holdNotebook },
    ].map((actor) => ({
      ...actor,
      body: load(`src/camp/crew/${actor.id}-body.png`),
      arm: load(`src/camp/crew/${actor.id}-arm.png`),
    }));
    const pistol = load("src/inv/sprites/usp-s.png");

    function load(src) {
      const image = new Image();
      image.addEventListener("load", onAssetReady);
      image.src = src;
      return image;
    }

    function ready(image) {
      return image.complete && image.naturalWidth > 0;
    }

    function beat(phase, start, end) {
      if (phase <= start || phase >= end) return 0;
      return Math.sin(Math.PI * (phase - start) / (end - start));
    }

    function gunsmithPose(time) {
      const phase = ((time + 1.1) % 5.8) / 5.8;
      const wiping = beat(phase, .13, .81);
      const stroke = Math.sin(phase * 52) * wiping;
      return {
        lean: .025 + wiping * .046,
        arm: .43 - wiping * .23 + stroke * .065,
        support: [11 + stroke * 11, 17 - wiping * 9 + stroke * 3],
        activity: wiping,
        phase,
      };
    }

    function engineerPose(time) {
      const age = weldPhase(time);
      const working = Math.max(0, 1 - age / 1.32);
      return {
        lean: .018 + working * .064,
        arm: .36 + .17 * working + Math.sin(time * 29) * working * .025,
        support: [7 + working * 4, 22 - working * 9],
        activity: working,
        phase: age,
      };
    }

    function chemistPose(time) {
      const phase = ((time + 2.45) % 7.2) / 7.2;
      const pouring = beat(phase, .23, .76);
      return {
        lean: .01 + pouring * .056,
        arm: .12 + pouring * .37,
        support: [13 - pouring * 3, 28 - pouring * 8],
        activity: pouring,
        phase,
      };
    }

    function researcherPose(time) {
      const phase = ((time + 1.8) % 6.3) / 6.3;
      const writing = beat(phase, .12, .75);
      return {
        lean: .035 + writing * .062,
        arm: .35 + Math.sin(phase * 64) * writing * .10,
        support: [9, 16 + Math.sin(phase * Math.PI * 2) * 2],
        activity: writing,
        phase,
      };
    }

    function holdPistol(pose) {
      if (!ready(pistol)) return;
      ctx.translate(1, 2);
      ctx.rotate(.21 + pose.activity * .14);
      ctx.scale(-1, 1);
      ctx.drawImage(pistol, -31, -10, 38, 19);
    }

    function wipe(pose) {
      ctx.rotate(-.43 + pose.activity * .42);
      ctx.fillStyle = "#bfa88e";
      ctx.beginPath();
      ctx.moveTo(-5, -2);
      ctx.lineTo(8, -5);
      ctx.lineTo(13, 2);
      ctx.lineTo(9, 11);
      ctx.lineTo(-1, 8);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#f1d7b78d";
      ctx.fillRect(0, -2, 9, 1.3);
    }

    function weld(pose) {
      ctx.strokeStyle = "#736e68";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(0, 3);
      ctx.lineTo(25, 5);
      ctx.stroke();
      ctx.strokeStyle = pose.activity > .12 ? "#ffd4a0" : "#b7a591";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(19, 5);
      ctx.lineTo(29, 6);
      ctx.stroke();
      if (pose.activity <= .12) return;
      ctx.shadowBlur = 13;
      ctx.shadowColor = "#8fbfe8";
      ctx.fillStyle = "#fff0ca";
      ctx.globalAlpha = .60 + Math.sin(pose.phase * 41) * .30;
      ctx.fillRect(28, 3, 4.3, 4.3);
    }

    function pour(pose) {
      ctx.translate(6, 3);
      ctx.rotate(-.20 - pose.activity * .55);
      ctx.fillStyle = "#886b59";
      ctx.fillRect(0, 1, 6, 4);
      ctx.fillStyle = "#433642";
      ctx.fillRect(-1, 5, 8, 16);
      ctx.fillStyle = "#c397b5";
      ctx.fillRect(0, 11, 6, 9);
      ctx.fillStyle = "#e9d6bf95";
      ctx.fillRect(0, 6, 1.1, 12);
      if (pose.activity < .60) return;
      ctx.shadowColor = "#e0b691";
      ctx.shadowBlur = 7;
      ctx.fillStyle = "#efe2ab";
      const drop = (pose.phase * 33) % 1;
      ctx.fillRect(6 + drop * 5, 18 + drop * 11, 1.6, 2.2);
    }

    function holdBeaker(pose, angle) {
      ctx.rotate(-angle);
      ctx.translate(1, -8);
      ctx.fillStyle = "#b0a5b080";
      ctx.fillRect(-3, 0, 14, 16);
      ctx.fillStyle = "#a779a3";
      ctx.fillRect(-2, 10 - pose.activity * 4, 12, 5 + pose.activity * 4);
      ctx.fillStyle = "#eadbc3aa";
      ctx.fillRect(-3, 0, 14, 1.2);
      ctx.fillRect(-2, 2, 1.2, 12);
      for (let index = 0; index < 3; index++) {
        const drift = (pose.phase * 5.2 + index / 3) % 1;
        ctx.globalAlpha = Math.sin(Math.PI * drift) * .47 * pose.activity;
        ctx.fillStyle = "#cdb3a8";
        ctx.beginPath();
        ctx.ellipse(5 - drift * 8, -drift * 19, 1 + drift * 4, 1 + drift * 2, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    function holdNotebook(_pose, angle) {
      ctx.translate(-4, -7);
      ctx.rotate(.23 - angle);
      ctx.fillStyle = "#4a4031";
      ctx.fillRect(-2, -2, 26, 16);
      ctx.fillStyle = "#c9bd9c";
      ctx.fillRect(0, 0, 22, 12);
      ctx.fillStyle = "#594d42";
      for (let y = 3; y < 11; y += 3) ctx.fillRect(3, y, 14 - y / 2, 1);
    }

    function write(pose) {
      ctx.strokeStyle = "#c9a968";
      ctx.lineWidth = 1.65;
      ctx.beginPath();
      ctx.moveTo(1, -2);
      ctx.lineTo(12 + pose.activity * 2, 11);
      ctx.stroke();
      ctx.fillStyle = "#373126";
      ctx.fillRect(11 + pose.activity * 2, 10, 2, 2.5);
    }

    function drawArm(actor, shoulder, wrist, farSide = false) {
      const sourceX = actor.grip[0] - actor.shoulder[0];
      const sourceY = actor.grip[1] - actor.shoulder[1];
      const targetX = wrist[0] - shoulder[0];
      const targetY = wrist[1] - shoulder[1];
      const angle = Math.atan2(targetY, targetX) - Math.atan2(sourceY, sourceX);
      const reach = Math.hypot(targetX, targetY) / Math.hypot(sourceX, sourceY);
      ctx.save();
      ctx.translate(shoulder[0] - actor.anchor, shoulder[1] - 183);
      ctx.rotate(angle);
      ctx.scale(reach, reach);
      if (farSide) ctx.filter = "brightness(.74) saturate(.83)";
      ctx.drawImage(actor.arm, -actor.shoulder[0], -actor.shoulder[1]);
      ctx.restore();
      return angle;
    }

    function drawProp(actor, wrist, angle, tool, pose) {
      ctx.save();
      ctx.translate(wrist[0] - actor.anchor, wrist[1] - 183);
      ctx.rotate(angle);
      tool(pose, angle);
      ctx.restore();
    }

    function castShadow(actor) {
      const away = (actor.x - actor.fixture[0]) * .13;
      scene.save();
      scene.fillStyle = "#08070b48";
      scene.beginPath();
      scene.ellipse(actor.x + away, actor.floor - 1, 42 * actor.scale, 6, away * .01, 0, Math.PI * 2);
      scene.fill();
      scene.fillStyle = "#09070ba8";
      scene.beginPath();
      scene.ellipse(actor.x, actor.floor - 1, 28 * actor.scale, 3.5, 0, 0, Math.PI * 2);
      scene.fill();
      scene.restore();
    }

    function lightActor(actor, pose, level, time) {
      const [x, y, tint] = actor.fixture;
      const dx = x - actor.x;
      const dy = y - (actor.floor - 88 * actor.scale);
      const distance = Math.max(1, Math.hypot(dx, dy));
      const lightX = dx / distance;
      const lightY = dy / distance;
      const centerY = feetY - 90;
      ctx.save();
      ctx.globalCompositeOperation = "source-atop";
      const shadow = ctx.createLinearGradient(
        feetX + lightX * 112, centerY + lightY * 112,
        feetX - lightX * 112, centerY - lightY * 112,
      );
      shadow.addColorStop(0, "#09091010");
      shadow.addColorStop(.50, "#100d164d");
      shadow.addColorStop(1, "#09090ec4");
      ctx.fillStyle = shadow;
      ctx.fillRect(0, 0, cel.width, cel.height);

      const litX = feetX + lightX * 52;
      const litY = centerY + lightY * 55;
      const bounce = ctx.createRadialGradient(litX, litY, 0, litX, litY, 117);
      bounce.addColorStop(0, tint + "c7");
      bounce.addColorStop(.62, tint + "54");
      bounce.addColorStop(1, tint + "00");
      ctx.globalAlpha = .21 + level * .30 + Math.sin(time * 3 + actor.x) * .025;
      ctx.fillStyle = bounce;
      ctx.fillRect(0, 0, cel.width, cel.height);

      if (actor.station === "oficina" && pose.activity > .12) {
        const arc = ctx.createRadialGradient(137, 67, 0, 137, 67, 66);
        arc.addColorStop(0, "#cae3efc4");
        arc.addColorStop(1, "#a6c4e000");
        ctx.globalAlpha = pose.activity * .43;
        ctx.fillStyle = arc;
        ctx.fillRect(0, 0, cel.width, cel.height);
      }
      ctx.restore();
    }

    function drawActor(actor, time, level) {
      if (!ready(actor.body) || !ready(actor.arm)) return;
      const pose = actor.pose(time);
      castShadow(actor);
      ctx.clearRect(0, 0, cel.width, cel.height);
      ctx.save();
      ctx.translate(feetX, feetY);
      ctx.rotate(pose.lean + Math.sin(time * 1.7 + actor.x) * .009);
      const [sx, sy] = actor.shoulder;
      const dx = actor.grip[0] - sx;
      const dy = actor.grip[1] - sy;
      const cos = Math.cos(pose.arm);
      const sin = Math.sin(pose.arm);
      const wrist = [sx + dx * cos - dy * sin, sy + dx * sin + dy * cos];
      const supportWrist = [wrist[0] + pose.support[0], wrist[1] + pose.support[1]];
      const supportAngle = drawArm(actor, [sx + 14, sy + 5], supportWrist, true);
      ctx.drawImage(actor.body, -actor.anchor, -183);
      drawArm(actor, actor.shoulder, wrist);
      if (actor.supportTool && !actor.supportOnTop) drawProp(actor, supportWrist, supportAngle, actor.supportTool, pose);
      drawProp(actor, wrist, pose.arm, actor.tool, pose);
      if (actor.supportOnTop) drawProp(actor, supportWrist, supportAngle, actor.supportTool, pose);
      ctx.restore();
      lightActor(actor, pose, level, time);
      scene.drawImage(cel, actor.x - feetX * actor.scale, actor.floor - feetY * actor.scale,
        cel.width * actor.scale, cel.height * actor.scale);
    }

    function drawBenchDetails(time, level) {
      scene.save();
      scene.globalAlpha = .13 + researcherPose(time).activity * .20 + level * .21;
      scene.fillStyle = "#b1d2ea";
      scene.fillRect(1121, 441, 20, 14);
      scene.globalAlpha = .52 + level * .28;
      scene.fillRect(1123, 443 + (time * 9) % 10, 16, 1);
      scene.restore();
    }

    return {
      assetsReady: Promise.allSettled([pistol, ...crew.flatMap(actor => [actor.body, actor.arm])].map(image => image.decode())),
      draw(time, lighting) {
        for (const actor of crew) drawActor(actor, time, lighting[actor.station].level);
        drawBenchDetails(time, lighting.pesquisa.level);
      },
    };
  };
})();
