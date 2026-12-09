(function () {
  "use strict";

  window.createCampWeather = function (mid, near, width, height, random) {
    const shelters = new Path2D();
    shelters.rect(0, 0, width, height);
    shelters.addPath(new Path2D(
      "M71 475 137 430 335 442 348 521H67Z M554 384 643 300 799 300 902 337 901 387Z " +
      "M1301 493 1364 476 1588 465 1631 507 1593 579H1337Z M619 686 678 641 846 645 959 694 966 756H632Z",
    ));
    const sky = new Path2D(
      "M790 0H1620L1626 94 1555 127 1507 122 1474 105 1461 58 1394 18 " +
      "1369 56 1329 115 1259 81 1218 106 1168 109 1106 127 1097 135 1031 129 983 126 851 112 790 117Z",
    );
    const puddles = [
      [288, 795, 53, 7], [376, 824, 78, 11], [694, 813, 91, 15],
      [801, 857, 75, 11], [1035, 820, 106, 9], [960, 882, 72, 12],
      [1136, 783, 85, 5], [1261, 817, 89, 12], [1487, 682, 39, 6],
    ];
    const farRain = makeRain(78, 11, 26, 240, 420);
    const middleRain = makeRain(40, 19, 42, 390, 680);
    const nearRain = makeRain(18, 32, 66, 590, 970);
    const ripples = Array.from({ length: 18 }, () => makeRipple(true));
    const weldSparks = Array.from({ length: 29 }, () => ({
      x: random(-134, 115),
      y: random(-156, -31),
      life: random(.24, .88),
      delay: random(0, .40),
    }));
    const weldPoint = { x: 1474, y: 539 };
    let nextStorm = random(8, 13);
    let strike = null;

    function makeRain(count, minLength, maxLength, minSpeed, maxSpeed) {
      return Array.from({ length: count }, () => ({
        x: random(0, width), y: random(0, height),
        length: random(minLength, maxLength), speed: random(minSpeed, maxSpeed),
      }));
    }

    function makeRipple(initial) {
      const [x, y, rangeX, rangeY] = puddles[Math.floor(random(0, puddles.length))];
      const life = random(.40, 1.0);
      return {
        x: x + random(-rangeX, rangeX),
        y: y + random(-rangeY, rangeY),
        radius: random(5, 17) * (.75 + (y - 680) / 280),
        life,
        age: initial ? random(0, life) : 0,
      };
    }

    function streaks(ctx, rain, delta, time, color, thickness) {
      const wind = .32 + .19 * Math.sin(time * .79) + .085 * Math.sin(time * 2.4);
      ctx.strokeStyle = color;
      ctx.lineWidth = thickness;
      ctx.beginPath();
      for (const drop of rain) {
        drop.y += drop.speed * delta;
        drop.x -= drop.speed * wind * delta;
        if (drop.y > height + drop.length) {
          drop.y = -drop.length;
          drop.x = random(0, width + 90);
        }
        if (drop.x < -80) drop.x += width + 160;
        ctx.moveTo(drop.x + drop.length * wind, drop.y - drop.length);
        ctx.lineTo(drop.x, drop.y);
      }
      ctx.stroke();
    }

    const beam = document.createElement("canvas");
    beam.width = 530;
    beam.height = 220;
    {
      const ctx = beam.getContext("2d");
      const fade = ctx.createLinearGradient(0, 0, 530, 0);
      fade.addColorStop(0, "#f5dcab78");
      fade.addColorStop(.23, "#ebbf874b");
      fade.addColorStop(1, "#bd9b6700");
      ctx.fillStyle = fade;
      ctx.beginPath();
      ctx.moveTo(0, 106);
      ctx.lineTo(530, 16);
      ctx.lineTo(530, 204);
      ctx.lineTo(0, 114);
      ctx.closePath();
      ctx.fill();
    }
    const cloud = document.createElement("canvas");
    cloud.width = 240;
    cloud.height = 72;
    {
      const ctx = cloud.getContext("2d");
      for (const [x, y, radius] of [[58, 40, 49], [104, 25, 38], [143, 36, 51], [178, 44, 32]]) {
        const falloff = ctx.createRadialGradient(x, y, 0, x, y, radius);
        falloff.addColorStop(0, "#a9a6b32e");
        falloff.addColorStop(.52, "#827d9a21");
        falloff.addColorStop(1, "#574d6900");
        ctx.fillStyle = falloff;
        ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
      }
    }

    function paintClouds(time) {
      mid.save();
      mid.clip(sky);
      for (let index = 0; index < 4; index++) {
        const offset = (time * (7 + index) + index * 245) % 1050;
        mid.globalAlpha = .68 - index * .10;
        mid.drawImage(cloud, 650 + offset, 11 + index * 16, 380, 52);
      }
      mid.restore();
    }

    function projectBeam(x, y, angle, length, spread, intensity) {
      mid.save();
      mid.translate(x, y);
      mid.rotate(angle);
      mid.globalAlpha = intensity;
      mid.drawImage(beam, 0, -spread / 2, length, spread);
      mid.restore();
    }

    function paintBeam(time) {
      projectBeam(1355, 304, 2.72 + Math.sin(time * .46) * .27, 530, 220, .49 + Math.sin(time * 1.7) * .13);
    }

    function paintRipples(delta) {
      mid.lineWidth = 1;
      for (let i = 0; i < ripples.length; i++) {
        if (ripples[i].age + delta >= ripples[i].life) ripples[i] = makeRipple(false);
        const ring = ripples[i];
        ring.age += delta;
        const progress = ring.age / ring.life;
        const radius = 1 + ring.radius * progress;
        mid.globalAlpha = Math.sin(Math.PI * progress) * .65;
        mid.strokeStyle = "#dec6a1";
        mid.beginPath();
        mid.ellipse(ring.x, ring.y, radius, radius * .32, -.04, 0, Math.PI * 2);
        mid.stroke();
      }
      mid.globalAlpha = 1;
    }

    function weldPhase(time) {
      return (time + 6.3) % 7.1;
    }

    function paintWeld(time) {
      const age = weldPhase(time);
      if (age >= 1.35) return;
      const glow = Math.max(0, 1 - age * 1.55) * (.73 + .27 * Math.sin(age * 47));
      if (glow > 0) {
        const { x, y } = weldPoint;
        const pool = mid.createRadialGradient(x, y, 0, x, y, 123);
        pool.addColorStop(0, "#ffefceef");
        pool.addColorStop(.21, "#b9d9f1ad");
        pool.addColorStop(1, "#8eb9d400");
        mid.globalAlpha = glow * .76;
        mid.fillStyle = pool;
        mid.fillRect(x - 123, y - 123, 246, 246);
      }
      mid.strokeStyle = "#ffc074";
      for (const piece of weldSparks) {
        const t = age - piece.delay;
        if (t < 0 || t >= piece.life) continue;
        const x = weldPoint.x + piece.x * t;
        const y = weldPoint.y + piece.y * t + 135 * t ** 2;
        if (y > 608) continue;
        mid.globalAlpha = 1 - t / piece.life;
        mid.lineWidth = 1.3;
        mid.beginPath();
        mid.moveTo(x - piece.x * .044, y - (piece.y + 270 * t) * .044);
        mid.lineTo(x, y);
        mid.stroke();
      }
      mid.globalAlpha = 1;
    }

    function paintStorm(time) {
      if (!strike && time >= nextStorm) {
        const x = random(966, 1148);
        strike = {
          time,
          bolt: new Path2D(`M${x} -3l15 28 -21 15 24 15 -11 30 26 24 -7 18m-23-71 -30 15 -13 21`),
        };
      }
      if (!strike) return;
      const age = time - strike.time;
      if (age >= .82) {
        strike = null;
        nextStorm = time + random(13, 23);
        return;
      }
      const flash = Math.sin(Math.PI * age / .82) * (1 - age * .60);
      mid.save();
      mid.globalAlpha = flash * .12;
      mid.fillStyle = "#8faac5";
      mid.fillRect(0, 0, width, height);
      mid.clip(sky);
      mid.globalAlpha = flash * .43;
      mid.fillStyle = "#a0bad8";
      mid.fillRect(780, 0, 875, 146);
      if (age < .40) {
        mid.globalAlpha = Math.sin(Math.PI * age / .40) * .83;
        mid.strokeStyle = "#d4e2f5";
        mid.shadowColor = "#bdd0ee";
        mid.shadowBlur = 15;
        mid.lineWidth = 2.6;
        mid.stroke(strike.bolt);
      }
      mid.restore();
    }

    function paintBats(time) {
      const drift = time % 18;
      if (drift > 8.5) return;
      mid.save();
      mid.clip(sky);
      mid.fillStyle = "#12111c";
      for (let i = 0; i < 7; i++) {
        const x = 1520 - drift * 80 + i * 29;
        const y = 67 - drift * 3 + Math.sin(drift * 2.3 + i) * 12 + i % 3 * 11;
        const sweep = Math.sin(drift * 17 + i * 2) * 5;
        mid.globalAlpha = (.70 + .25 * Math.sin(i)) * Math.min(1, drift * 4, (8.5 - drift) * 2);
        mid.beginPath();
        mid.moveTo(x - 10, y + sweep);
        mid.quadraticCurveTo(x - 5, y - 3, x, y);
        mid.quadraticCurveTo(x + 5, y - 2, x + 10, y + sweep * .8);
        mid.quadraticCurveTo(x + 3, y + 1, x, y + 3);
        mid.quadraticCurveTo(x - 3, y + 1, x - 10, y + sweep);
        mid.fill();
      }
      mid.restore();
    }

    return {
      weldPhase,
      projectBeam,
      midground(delta, time) {
        paintClouds(time);
        paintStorm(time);
        paintBats(time);
        paintBeam(time);
        paintWeld(time);
        paintRipples(delta);
        mid.save();
        mid.clip(shelters, "evenodd");
        streaks(mid, farRain, delta, time, "#bed2e250", .85);
        streaks(mid, middleRain, delta, time, "#b8cad465", 1.25);
        mid.restore();
      },
      foreground(delta, time) {
        streaks(near, nearRain, delta, time, "#d3e2ec59", 1.6);
      },
    };
  };
})();
