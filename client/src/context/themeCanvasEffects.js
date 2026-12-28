// ============================================
// STUDY CAFE - BESPOKE CANVAS RENDERERS
// Full-screen theme effects + custom cursor pointers & trails
// ============================================

function drawMapleLeafPath(ctx, r) {
    ctx.beginPath();
    ctx.moveTo(0, -r);
    ctx.lineTo(r * 0.24, -r * 0.34);
    ctx.lineTo(r * 0.86, -r * 0.54);
    ctx.lineTo(r * 0.48, -r * 0.05);
    ctx.lineTo(r * 0.9, r * 0.14);
    ctx.lineTo(r * 0.28, r * 0.28);
    ctx.lineTo(r * 0.18, r * 0.88);
    ctx.lineTo(0, r * 0.48);
    ctx.lineTo(-r * 0.18, r * 0.88);
    ctx.lineTo(-r * 0.28, r * 0.28);
    ctx.lineTo(-r * 0.9, r * 0.14);
    ctx.lineTo(-r * 0.48, -r * 0.05);
    ctx.lineTo(-r * 0.86, -r * 0.54);
    ctx.lineTo(-r * 0.24, -r * 0.34);
    ctx.closePath();
}

function drawFourPointStar(ctx, outerR, innerR) {
    ctx.beginPath();
    for (let i = 0; i < 8; i += 1) {
        const angle = (i * Math.PI) / 4 - Math.PI / 2;
        const rad = i % 2 === 0 ? outerR : innerR;
        const px = Math.cos(angle) * rad;
        const py = Math.sin(angle) * rad;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
    }
    ctx.closePath();
}

function drawSnowflakeShape(ctx, r) {
    for (let i = 0; i < 6; i += 1) {
        ctx.save();
        ctx.rotate((i * Math.PI) / 3);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(0, -r);
        ctx.moveTo(0, -r * 0.58);
        ctx.lineTo(r * 0.24, -r * 0.78);
        ctx.moveTo(0, -r * 0.58);
        ctx.lineTo(-r * 0.24, -r * 0.78);
        ctx.stroke();
        ctx.restore();
    }
}

function drawPetalPath(ctx, r) {
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.95);
    ctx.bezierCurveTo(r * 0.65, -r * 0.42, r * 0.58, r * 0.45, 0, r * 0.88);
    ctx.bezierCurveTo(-r * 0.58, r * 0.45, -r * 0.65, -r * 0.42, 0, -r * 0.95);
    ctx.closePath();
}

function drawLeafWithVein(ctx, r, strokeAlpha) {
    ctx.beginPath();
    ctx.moveTo(0, -r);
    ctx.bezierCurveTo(r * 0.72, -r * 0.46, r * 0.76, r * 0.42, 0, r);
    ctx.bezierCurveTo(-r * 0.76, r * 0.42, -r * 0.72, -r * 0.46, 0, -r);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = `rgba(225, 250, 215, ${strokeAlpha})`;
    ctx.lineWidth = Math.max(0.8, r * 0.11);
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.65);
    ctx.lineTo(0, r * 0.68);
    ctx.stroke();
}

function drawDropletPath(ctx, r) {
    ctx.beginPath();
    ctx.moveTo(0, -r);
    ctx.bezierCurveTo(r * 0.65, -r * 0.1, r * 0.55, r * 0.75, 0, r * 0.92);
    ctx.bezierCurveTo(-r * 0.55, r * 0.75, -r * 0.65, -r * 0.1, 0, -r);
    ctx.closePath();
}

// ============================================
// 1. FULL-SCREEN AMBIENT THEME EFFECTS
// ============================================

export function createAmbientParticles(config, width, height) {
    const mode = config.mode;
    const countMap = {
        clouds: 16,
        mist: 14,
        rays: 28,
        breeze: 32,
        wind: 38,
        thunder: 0,
        fireflies: 42,
        stars: 0,
        orbit: 34,
        autumn: 44,
        blossom: 46,
        monsoon: 42,
        sunbeams: 40,
    };
    const count = countMap[mode] ?? 42;

    return Array.from({ length: count }, (_, idx) => {
        const color = config.colors[idx % config.colors.length];
        const fracX = ((idx * 97 + 13) % 100) / 100;
        const fracY = ((idx * 53 + 29) % 100) / 100;
        const seed = (idx * 37) % 100;

        let vx = ((idx % 5) - 2) * 0.18;
        let vy = 0.22 + (idx % 4) * 0.16;
        let size = 3 + (idx % 5) * 1.4;

        if (mode === 'clouds') {
            vx = 0.25 + (idx % 4) * 0.14;
            vy = ((idx % 3) - 1) * 0.04;
            size = 42 + (idx % 5) * 18;
        } else if (mode === 'mist') {
            vx = 0.28 + (idx % 3) * 0.16;
            vy = 0;
            size = 90 + (idx % 4) * 45;
        } else if (mode === 'breeze' || mode === 'wind') {
            vx = 1.6 + (idx % 5) * 0.55;
            vy = mode === 'wind' ? 0.55 + (idx % 3) * 0.2 : ((idx % 3) - 1) * 0.14;
            size = 18 + (idx % 4) * 9;
        } else if (mode === 'thunder') {
            vx = 2.4 + (idx % 4) * 0.7;
            vy = 1.2 + (idx % 3) * 0.45;
            size = 20 + (idx % 4) * 8;
        } else if (mode === 'stars') {
            vx = ((idx % 3) - 1) * 0.05;
            vy = ((idx % 3) - 1) * 0.04;
            size = 1.5 + (idx % 4) * 1.1;
        } else if (mode === 'orbit') {
            vx = ((idx % 5) - 2) * 0.12;
            vy = ((idx % 4) - 1.5) * 0.08;
            size = 5 + (idx % 4) * 2.5;
        } else if (mode === 'fireflies') {
            vx = ((idx % 5) - 2) * 0.18;
            vy = -0.18 - (idx % 3) * 0.1;
            size = 2.8 + (idx % 4) * 1.2;
        } else if (mode === 'autumn' || mode === 'blossom' || mode === 'monsoon') {
            vx = mode === 'monsoon' ? 0.85 + (idx % 3) * 0.35 : ((idx % 5) - 2) * 0.25;
            vy = 0.45 + (idx % 4) * 0.22;
            size = 5 + (idx % 4) * 2.2;
        } else if (mode === 'rays' || mode === 'sunbeams') {
            vx = 0.12 + (idx % 3) * 0.08;
            vy = -0.12 + (idx % 3) * 0.1;
            size = 3.5 + (idx % 4) * 1.6;
        }

        return {
            x: fracX * width,
            y: fracY * height,
            vx,
            vy,
            size,
            color,
            rotation: idx * 0.7,
            spin: ((idx % 5) - 2) * 0.012,
            phase: idx * 0.85,
            variant: seed % 3,
        };
    });
}

export function createAmbientSpecialState() {
    return {
        meteors: [],
        flashAlpha: 0,
        boltPoints: null,
        tick: 0,
    };
}

export function renderAmbientFrame(ctx, particles, config, special, width, height) {
    const mode = config.mode;
    special.tick += 1;
    ctx.clearRect(0, 0, width, height);

    // Special background layers (morning sunbeams, lightning sky flashes)
    if (mode === 'rays') {
        ctx.save();
        for (let i = 0; i < 4; i += 1) {
            const sway = Math.sin(special.tick * 0.008 + i * 1.5) * 35;
            const startX = width * (0.12 + i * 0.24) + sway;
            const grad = ctx.createLinearGradient(startX, 0, startX + 180, height * 0.85);
            const pulse = 0.08 + Math.sin(special.tick * 0.012 + i) * 0.035;
            grad.addColorStop(0, `rgba(255, 248, 214, ${pulse * 1.4})`);
            grad.addColorStop(0.6, `rgba(216, 239, 255, ${pulse * 0.7})`);
            grad.addColorStop(1, 'rgba(255, 248, 214, 0)');
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.moveTo(startX, 0);
            ctx.lineTo(startX + 115, 0);
            ctx.lineTo(startX + 320, height);
            ctx.lineTo(startX + 140, height);
            ctx.closePath();
            ctx.fill();
        }
        ctx.restore();
    }

    // Draw particles per mode
    for (const p of particles) {
        p.phase += 0.024;
        p.rotation += p.spin;
        const sway =
            mode === 'blossom' || mode === 'autumn' || mode === 'fireflies'
                ? Math.sin(p.phase) * 0.45
                : 0;
        p.x += p.vx + sway;
        p.y += p.vy;

        const pad = Math.max(24, p.size * 2.2);
        if (p.y > height + pad) {
            p.y = -pad;
            p.x = (p.x + width) % width;
        } else if (p.y < -pad) {
            p.y = height + pad;
            p.x = (p.x + width) % width;
        }
        if (p.x > width + pad) p.x = -pad;
        else if (p.x < -pad) p.x = width + pad;

        const shimmer = 0.55 + Math.sin(p.phase) * 0.35;
        const [r, g, b] = p.color;

        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(mode === 'clouds' || mode === 'mist' || mode === 'breeze' ? 0 : p.rotation);

        if (mode === 'autumn') {
            ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${0.55 * shimmer + 0.18})`;
            drawMapleLeafPath(ctx, p.size * 1.25);
            ctx.fill();
        } else if (mode === 'blossom') {
            ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${0.55 * shimmer + 0.2})`;
            drawPetalPath(ctx, p.size * 1.05);
            ctx.fill();
        } else if (mode === 'monsoon') {
            ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${0.5 * shimmer + 0.18})`;
            drawLeafWithVein(ctx, p.size * 1.05, 0.35);
        } else if (mode === 'orbit') {
            ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, ${0.48 * shimmer})`;
            ctx.lineWidth = 1.1;
            ctx.beginPath();
            ctx.ellipse(0, 0, p.size * 2.1, p.size * 0.78, 0, 0, Math.PI * 2);
            ctx.stroke();
            const dotX = Math.cos(p.phase * 1.3) * p.size * 2.1;
            const dotY = Math.sin(p.phase * 1.3) * p.size * 0.78;
            ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${0.82 * shimmer})`;
            ctx.beginPath();
            ctx.arc(dotX, dotY, Math.max(1.5, p.size * 0.32), 0, Math.PI * 2);
            ctx.fill();
        } else if (mode === 'sunbeams' || mode === 'rays') {
            ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${0.58 * shimmer})`;
            drawFourPointStar(ctx, p.size * 1.4, p.size * 0.38);
            ctx.fill();
        } else if (mode === 'fireflies') {
            const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, p.size * 3.4);
            glow.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${0.85 * shimmer})`);
            glow.addColorStop(0.45, `rgba(${r}, ${g}, ${b}, ${0.32 * shimmer})`);
            glow.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
            ctx.fillStyle = glow;
            ctx.beginPath();
            ctx.arc(0, 0, p.size * 3.4, 0, Math.PI * 2);
            ctx.fill();
        } else if (mode === 'clouds') {
            const puffGrad = ctx.createRadialGradient(0, 0, p.size * 0.15, 0, 0, p.size * 1.5);
            puffGrad.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0.16)`);
            puffGrad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
            ctx.fillStyle = puffGrad;
            ctx.beginPath();
            ctx.ellipse(0, 0, p.size * 1.6, p.size * 0.72, 0, 0, Math.PI * 2);
            ctx.fill();
        } else if (mode === 'mist') {
            const mistGrad = ctx.createRadialGradient(0, 0, p.size * 0.1, 0, 0, p.size * 2.2);
            mistGrad.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0.15)`);
            mistGrad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
            ctx.fillStyle = mistGrad;
            ctx.beginPath();
            ctx.ellipse(0, 0, p.size * 2.4, p.size * 0.48, 0, 0, Math.PI * 2);
            ctx.fill();
        } else if (mode === 'breeze' || mode === 'wind') {
            if (mode === 'wind' && p.variant === 0) {
                ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${0.5 * shimmer})`;
                drawLeafWithVein(ctx, 6.5, 0.35);
            } else {
                ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, ${0.34 * shimmer})`;
                ctx.lineWidth = 1.25;
                ctx.lineCap = 'round';
                ctx.beginPath();
                ctx.moveTo(-p.size, 0);
                ctx.bezierCurveTo(
                    -p.size * 0.35,
                    -p.size * 0.32,
                    p.size * 0.35,
                    p.size * 0.32,
                    p.size,
                    0
                );
                ctx.stroke();
            }
        }
        ctx.restore();
    }

    // Shooting stars only (Night)
    if (mode === 'stars') {
        if (Math.random() < 0.045 && special.meteors.length < 5) {
            special.meteors.push({
                x: width * (0.25 + Math.random() * 0.75),
                y: Math.random() * height * 0.5,
                vx: -9 - Math.random() * 5.5,
                vy: 3.2 + Math.random() * 2.6,
                len: 95 + Math.random() * 90,
                life: 0,
                maxLife: 28 + Math.random() * 14,
            });
        }
        for (let i = special.meteors.length - 1; i >= 0; i -= 1) {
            const m = special.meteors[i];
            m.x += m.vx;
            m.y += m.vy;
            m.life += 1;
            if (m.life >= m.maxLife) {
                special.meteors.splice(i, 1);
                continue;
            }
            const alpha = Math.sin((m.life / m.maxLife) * Math.PI) * 0.9;
            const tailX = m.x - m.vx * (m.len / 12);
            const tailY = m.y - m.vy * (m.len / 12);
            const grad = ctx.createLinearGradient(m.x, m.y, tailX, tailY);
            grad.addColorStop(0, `rgba(255, 252, 240, ${alpha})`);
            grad.addColorStop(0.35, `rgba(198, 228, 255, ${alpha * 0.6})`);
            grad.addColorStop(1, 'rgba(179, 220, 255, 0)');
            ctx.strokeStyle = grad;
            ctx.lineWidth = 2.1;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(m.x, m.y);
            ctx.lineTo(tailX, tailY);
            ctx.stroke();

            ctx.fillStyle = `rgba(255, 253, 245, ${alpha})`;
            ctx.beginPath();
            ctx.arc(m.x, m.y, 2, 0, Math.PI * 2);
            ctx.fill();
        }
    }

    // Periodic lightning flashes & forked sky bolts (Thunder / Monsoon)
    if (mode === 'thunder' || mode === 'monsoon') {
        const triggerChance = mode === 'thunder' ? 0.008 : 0.004;
        if (special.flashAlpha <= 0.01 && Math.random() < triggerChance) {
            special.flashAlpha = mode === 'thunder' ? 0.38 : 0.22;
            const startX = width * (0.15 + Math.random() * 0.7);
            const pts = [{ x: startX, y: 0 }];
            let curX = startX;
            let curY = 0;
            const segments = mode === 'thunder' ? 8 : 5;
            for (let s = 0; s < segments; s += 1) {
                curX += (Math.random() - 0.5) * 65;
                curY += (height * 0.55) / segments;
                pts.push({ x: curX, y: curY });
            }
            special.boltPoints = pts;
        }
        if (special.flashAlpha > 0.01) {
            ctx.fillStyle = `rgba(224, 228, 255, ${special.flashAlpha * 0.32})`;
            ctx.fillRect(0, 0, width, height);
            if (special.boltPoints) {
                ctx.save();
                ctx.strokeStyle = `rgba(244, 246, 255, ${Math.min(1, special.flashAlpha * 2.4)})`;
                ctx.shadowColor = 'rgba(186, 190, 255, 0.9)';
                ctx.shadowBlur = 14;
                ctx.lineWidth = mode === 'thunder' ? 2.6 : 1.8;
                ctx.beginPath();
                special.boltPoints.forEach((pt, idx) => {
                    if (idx === 0) ctx.moveTo(pt.x, pt.y);
                    else ctx.lineTo(pt.x, pt.y);
                });
                ctx.stroke();
                ctx.restore();
            }
            special.flashAlpha *= 0.84;
            if (special.flashAlpha <= 0.02) {
                special.flashAlpha = 0;
                special.boltPoints = null;
            }
        }
    }
}

// ============================================
// 2. THEME-SPECIFIC CURSOR POINTERS & TRAILS
// ============================================

export function spawnCursorTrailParticles(trails, x, y, lastX, lastY, cursorConfig) {
    const particleType = cursorConfig.particle || 'sparkle';
    const countMap = {
        shooting: 4,
        maple: 2,
        petal: 3,
        leaf: 3,
        orbit: 2,
        sparkle: 3,
        dusk: 3,
        steam: 3,
        mist: 3,
        wind: 3,
        electric: 3,
        snow: 3,
    };
    const count = countMap[particleType] || 3;
    const moveAngle = Math.atan2(y - lastY, x - lastX);
    const tailAngle = Number.isFinite(moveAngle) ? moveAngle + Math.PI : Math.random() * Math.PI * 2;

    for (let i = 0; i < count; i += 1) {
        const color =
            cursorConfig.palette[Math.floor(Math.random() * cursorConfig.palette.length)];
        const angle = Math.random() * Math.PI * 2;
        const speed = 0.35 + Math.random() * 1.15;

        let vx = Math.cos(angle) * speed;
        let vy = Math.sin(angle) * speed;
        let radius = 6 + Math.random() * 6;
        let maxLife = 26 + Math.random() * 18;
        let rotation = Math.random() * Math.PI * 2;
        let spin = (Math.random() - 0.5) * 0.14;

        if (particleType === 'shooting') {
            vx = Math.cos(tailAngle) * (1.5 + Math.random() * 2.1) + (Math.random() - 0.5) * 0.4;
            vy = Math.sin(tailAngle) * (1.5 + Math.random() * 2.1) + (Math.random() - 0.5) * 0.4;
            rotation = tailAngle;
            spin = 0;
            radius = 12 + Math.random() * 14;
            maxLife = 18 + Math.random() * 12;
        } else if (particleType === 'maple' || particleType === 'petal' || particleType === 'leaf') {
            vx = (Math.random() - 0.5) * 1.4;
            vy = 0.55 + Math.random() * 0.9;
            radius = particleType === 'maple' ? 7 + Math.random() * 5 : 6 + Math.random() * 5;
            maxLife = 32 + Math.random() * 18;
        } else if (particleType === 'snow') {
            vx = (Math.random() - 0.5) * 0.9;
            vy = 0.55 + Math.random() * 0.85;
            radius = 5.5 + Math.random() * 4.5;
            maxLife = 30 + Math.random() * 16;
        } else if (particleType === 'steam' || particleType === 'mist') {
            vx = (Math.random() - 0.5) * 0.8;
            vy = particleType === 'steam' ? -0.6 - Math.random() * 0.7 : (Math.random() - 0.5) * 0.4;
            radius = 8 + Math.random() * 8;
            maxLife = 28 + Math.random() * 16;
        } else if (particleType === 'wind') {
            vx = Math.cos(tailAngle) * 1.4 + (Math.random() - 0.5) * 0.8;
            vy = Math.sin(tailAngle) * 0.8 + 0.35;
            rotation = tailAngle;
            spin = 0;
            radius = 9 + Math.random() * 8;
            maxLife = 22 + Math.random() * 12;
        } else if (particleType === 'electric') {
            vx = (Math.random() - 0.5) * 2.2;
            vy = (Math.random() - 0.5) * 2.2;
            radius = 8 + Math.random() * 7;
            maxLife = 14 + Math.random() * 8;
        } else if (particleType === 'orbit') {
            radius = 7 + Math.random() * 6;
            maxLife = 28 + Math.random() * 16;
        }

        trails.push({
            x,
            y,
            vx,
            vy,
            radius,
            rotation,
            spin,
            swayPhase: Math.random() * Math.PI * 2,
            variant: i % 2,
            life: 0,
            maxLife,
            color,
            type: particleType,
        });
    }

    if (trails.length > 130) {
        trails.splice(0, trails.length - 130);
    }
}

export function drawCursorTrailParticle(ctx, p) {
    const progress = p.life / p.maxLife;
    const alpha = Math.max(0, (1 - progress) * 0.85);
    const scale = Math.max(0.35, 1 - progress * 0.45);
    const r = p.radius * scale;
    const [cr, cg, cb] = p.color;

    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rotation);

    if (p.type === 'maple') {
        ctx.fillStyle = `rgba(${cr}, ${cg}, ${cb}, ${alpha})`;
        ctx.strokeStyle = `rgba(112, 55, 30, ${alpha * 0.5})`;
        ctx.lineWidth = 0.8;
        drawMapleLeafPath(ctx, r);
        ctx.fill();
        ctx.stroke();
    } else if (p.type === 'petal') {
        ctx.fillStyle = `rgba(${cr}, ${cg}, ${cb}, ${alpha})`;
        ctx.strokeStyle = `rgba(130, 58, 72, ${alpha * 0.35})`;
        ctx.lineWidth = 0.7;
        drawPetalPath(ctx, r);
        ctx.fill();
        ctx.stroke();
    } else if (p.type === 'shooting') {
        const len = r * 1.9;
        const grad = ctx.createLinearGradient(-len, 0, 2, 0);
        grad.addColorStop(0, `rgba(${cr}, ${cg}, ${cb}, 0)`);
        grad.addColorStop(0.5, `rgba(${cr}, ${cg}, ${cb}, ${alpha * 0.5})`);
        grad.addColorStop(1, `rgba(255, 252, 238, ${alpha})`);
        ctx.strokeStyle = grad;
        ctx.lineWidth = Math.max(1.5, r * 0.18);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-len, 0);
        ctx.lineTo(0, 0);
        ctx.stroke();
        ctx.fillStyle = `rgba(245, 250, 255, ${alpha})`;
        drawFourPointStar(ctx, Math.max(2.2, r * 0.28), Math.max(0.8, r * 0.09));
        ctx.fill();
    } else if (p.type === 'orbit') {
        ctx.strokeStyle = `rgba(${cr}, ${cg}, ${cb}, ${alpha * 0.85})`;
        ctx.lineWidth = 1.15;
        ctx.beginPath();
        ctx.ellipse(0, 0, r * 1.05, r * 0.42, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = `rgba(249, 252, 255, ${alpha})`;
        ctx.beginPath();
        ctx.arc(r * 0.78, 0, Math.max(1.5, r * 0.18), 0, Math.PI * 2);
        ctx.fill();
    } else if (p.type === 'sparkle') {
        ctx.fillStyle = `rgba(${cr}, ${cg}, ${cb}, ${alpha})`;
        drawFourPointStar(ctx, r * 0.95, r * 0.25);
        ctx.fill();
    } else if (p.type === 'dusk') {
        ctx.fillStyle = `rgba(${cr}, ${cg}, ${cb}, ${alpha})`;
        if (p.variant === 0) {
            drawFourPointStar(ctx, r * 0.85, r * 0.24);
            ctx.fill();
        } else {
            drawPetalPath(ctx, r * 0.8);
            ctx.fill();
        }
    } else if (p.type === 'leaf') {
        if (p.variant === 0) {
            ctx.fillStyle = `rgba(${cr}, ${cg}, ${cb}, ${alpha})`;
            drawLeafWithVein(ctx, r * 0.95, alpha * 0.5);
        } else {
            ctx.fillStyle = `rgba(148, 210, 255, ${alpha * 0.9})`;
            drawDropletPath(ctx, r * 0.55);
            ctx.fill();
        }
    } else if (p.type === 'snow') {
        ctx.strokeStyle = `rgba(${cr}, ${cg}, ${cb}, ${alpha})`;
        ctx.lineWidth = Math.max(1, r * 0.14);
        ctx.lineCap = 'round';
        drawSnowflakeShape(ctx, r * 0.85);
    } else if (p.type === 'steam') {
        ctx.strokeStyle = `rgba(${cr}, ${cg}, ${cb}, ${alpha * 0.75})`;
        ctx.lineWidth = Math.max(1.2, r * 0.18);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(0, r * 0.7);
        ctx.bezierCurveTo(-r * 0.55, r * 0.2, r * 0.55, -r * 0.2, 0, -r * 0.75);
        ctx.stroke();
    } else if (p.type === 'mist') {
        ctx.strokeStyle = `rgba(${cr}, ${cg}, ${cb}, ${alpha * 0.65})`;
        ctx.lineWidth = Math.max(1.4, r * 0.2);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-r, 0);
        ctx.bezierCurveTo(-r * 0.35, -r * 0.4, r * 0.35, r * 0.4, r, 0);
        ctx.stroke();
    } else if (p.type === 'wind') {
        ctx.strokeStyle = `rgba(${cr}, ${cg}, ${cb}, ${alpha * 0.8})`;
        ctx.lineWidth = Math.max(1.2, r * 0.16);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-r, -r * 0.15);
        ctx.bezierCurveTo(-r * 0.3, -r * 0.55, r * 0.3, r * 0.45, r, 0);
        ctx.stroke();
    } else if (p.type === 'electric') {
        ctx.strokeStyle = `rgba(${cr}, ${cg}, ${cb}, ${alpha})`;
        ctx.shadowColor = 'rgba(215, 220, 255, 0.85)';
        ctx.shadowBlur = 8;
        ctx.lineWidth = 1.6;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(-r * 0.7, -r * 0.5);
        ctx.lineTo(-r * 0.1, -r * 0.05);
        ctx.lineTo(-r * 0.3, r * 0.15);
        ctx.lineTo(r * 0.65, r * 0.6);
        ctx.stroke();
    }

    ctx.restore();
}

export function drawCustomCursorPointer(ctx, x, y, cursorConfig) {
    const size = cursorConfig.size || 24;
    const [cr, cg, cb] = cursorConfig.cursorColor;
    const [sr, sg, sb] = cursorConfig.cursorStroke;
    const fill = `rgba(${cr}, ${cg}, ${cb}, 0.96)`;
    const stroke = `rgba(${sr}, ${sg}, ${sb}, 0.92)`;
    const shape = cursorConfig.shape;

    ctx.save();
    ctx.translate(x, y);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (cursorConfig.glow !== false) {
        const glowColor = cursorConfig.palette[2] || cursorConfig.palette[0];
        ctx.shadowColor = `rgba(${glowColor[0]}, ${glowColor[1]}, ${glowColor[2]}, 0.72)`;
        ctx.shadowBlur = 12;
    }

    ctx.fillStyle = fill;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = Math.max(1.6, size * 0.085);

    if (shape === 'maple') {
        drawMapleLeafPath(ctx, size * 0.54);
        ctx.fill();
        ctx.stroke();
    } else if (shape === 'leaf') {
        ctx.beginPath();
        ctx.moveTo(0, -size * 0.56);
        ctx.bezierCurveTo(size * 0.46, -size * 0.34, size * 0.5, size * 0.28, 0, size * 0.56);
        ctx.bezierCurveTo(-size * 0.5, size * 0.28, -size * 0.46, -size * 0.34, 0, -size * 0.56);
        ctx.fill();
        ctx.stroke();
        ctx.strokeStyle = 'rgba(238, 255, 226, 0.85)';
        ctx.lineWidth = Math.max(1.1, size * 0.055);
        ctx.beginPath();
        ctx.moveTo(0, -size * 0.36);
        ctx.lineTo(0, size * 0.36);
        ctx.stroke();
    } else if (shape === 'cloud') {
        ctx.beginPath();
        ctx.arc(-size * 0.22, size * 0.08, size * 0.22, Math.PI, 0);
        ctx.arc(0, -size * 0.02, size * 0.3, Math.PI, 0);
        ctx.arc(size * 0.26, size * 0.1, size * 0.21, Math.PI, 0);
        ctx.lineTo(size * 0.44, size * 0.3);
        ctx.lineTo(-size * 0.42, size * 0.3);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
    } else if (shape === 'mist') {
        for (let i = 0; i < 3; i += 1) {
            const yy = (i - 1) * size * 0.22;
            ctx.beginPath();
            ctx.moveTo(-size * 0.44, yy);
            ctx.bezierCurveTo(
                -size * 0.1,
                yy - size * 0.18,
                size * 0.12,
                yy + size * 0.18,
                size * 0.44,
                yy
            );
            ctx.stroke();
        }
    } else if (shape === 'tornado') {
        for (let i = 0; i < 4; i += 1) {
            const yy = -size * 0.4 + i * size * 0.23;
            const w = size * (0.72 - i * 0.14);
            ctx.beginPath();
            ctx.moveTo(-w * 0.5, yy);
            ctx.bezierCurveTo(
                -w * 0.05,
                yy - size * 0.12,
                w * 0.52,
                yy - size * 0.04,
                w * 0.4,
                yy + size * 0.08
            );
            ctx.stroke();
        }
        ctx.beginPath();
        ctx.moveTo(-size * 0.16, size * 0.38);
        ctx.lineTo(size * 0.12, size * 0.38);
        ctx.lineTo(0, size * 0.62);
        ctx.closePath();
        ctx.fill();
    } else if (shape === 'bolt') {
        ctx.beginPath();
        ctx.moveTo(size * 0.08, -size * 0.56);
        ctx.lineTo(-size * 0.24, size * 0.04);
        ctx.lineTo(size * 0.04, size * 0.04);
        ctx.lineTo(-size * 0.1, size * 0.58);
        ctx.lineTo(size * 0.32, -size * 0.12);
        ctx.lineTo(size * 0.08, -size * 0.12);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
    } else if (shape === 'snowflake') {
        drawSnowflakeShape(ctx, size * 0.52);
        ctx.beginPath();
        ctx.arc(0, 0, size * 0.09, 0, Math.PI * 2);
        ctx.fill();
    } else {
        ctx.font = `${size}px serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 2.2;
        ctx.strokeText(cursorConfig.glyph || '✦', 0, 0);
        ctx.fillText(cursorConfig.glyph || '✦', 0, 0);
    }

    ctx.restore();
}
