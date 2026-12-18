/**
 * 二维码中心品牌 logo 绘制（与 IM 群二维码同一套几何与合成方式）。
 * 覆盖区域约占画布 3.6%，配合 H 级纠错；白底板圆角外透明，码点自然透出。
 */

export interface QrLogoGeometry {
  /** 白色圆角底板边长（画布像素） */
  plateSize: number;
  plateX: number;
  plateY: number;
  plateRadius: number;
  /** logo 边长（画布像素） */
  logoSize: number;
  logoX: number;
  logoY: number;
  logoRadius: number;
}

/** 底板边长 / 画布宽 */
export const QR_LOGO_PLATE_RATIO = 0.19;
/** logo 边长 / 画布宽 */
export const QR_LOGO_RATIO = 0.16;
/** 圆角半径 / 自身边长 */
export const QR_LOGO_RADIUS_RATIO = 0.22;

/** 计算居中的底板与 logo 矩形；size 非法时全 0，调用方据此跳过绘制。 */
export function logoGeometry(size: number): QrLogoGeometry {
  if (!Number.isFinite(size) || size <= 0) {
    return {
      plateSize: 0,
      plateX: 0,
      plateY: 0,
      plateRadius: 0,
      logoSize: 0,
      logoX: 0,
      logoY: 0,
      logoRadius: 0,
    };
  }
  const plateSize = Math.round(size * QR_LOGO_PLATE_RATIO);
  const logoSize = Math.round(size * QR_LOGO_RATIO);
  return {
    plateSize,
    plateX: Math.round((size - plateSize) / 2),
    plateY: Math.round((size - plateSize) / 2),
    plateRadius: Math.round(plateSize * QR_LOGO_RADIUS_RATIO),
    logoSize,
    logoX: Math.round((size - logoSize) / 2),
    logoY: Math.round((size - logoSize) / 2),
    logoRadius: Math.round(logoSize * QR_LOGO_RADIUS_RATIO),
  };
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.max(0, Math.min(r, Math.min(w, h) / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

export interface QrBrandOverlayGeometry {
  plate: number;
  logoSize: number;
  plateRadius: number;
  logoX: number;
  logoY: number;
  logoRadius: number;
}

const ZERO_OVERLAY: QrBrandOverlayGeometry = {
  plate: 0,
  logoSize: 0,
  plateRadius: 0,
  logoX: 0,
  logoY: 0,
  logoRadius: 0,
};

/** overlay 图内部几何：底板占满整张图，logo 按比例内缩居中。 */
export function qrBrandOverlayGeometry(
  plateSize: number,
): QrBrandOverlayGeometry {
  const plate = Math.round(plateSize);
  if (!Number.isFinite(plate) || plate <= 0) return { ...ZERO_OVERLAY };
  const logoSize = Math.round(plate * (QR_LOGO_RATIO / QR_LOGO_PLATE_RATIO));
  const inset = Math.round((plate - logoSize) / 2);
  return {
    plate,
    logoSize,
    plateRadius: Math.round(plate * QR_LOGO_RADIUS_RATIO),
    logoX: inset,
    logoY: inset,
    logoRadius: Math.round(logoSize * QR_LOGO_RADIUS_RATIO),
  };
}

export function drawQrBrandOverlay(
  ctx: CanvasRenderingContext2D,
  plateSize: number,
  logo: CanvasImageSource,
): boolean {
  const g = qrBrandOverlayGeometry(plateSize);
  if (g.plate <= 0 || g.logoSize <= 0) return false;
  const box = logo as { width?: number; height?: number };
  if (!box.width || !box.height) return false;

  ctx.save();
  // 白色圆角底板：圆角外保持透明，不吞掉底层码点。
  ctx.fillStyle = '#FFFFFF';
  roundRectPath(ctx, 0, 0, g.plate, g.plate, g.plateRadius);
  ctx.fill();

  // logo 自身也裁圆角，与底板视觉一致。
  roundRectPath(ctx, g.logoX, g.logoY, g.logoSize, g.logoSize, g.logoRadius);
  ctx.clip();
  ctx.drawImage(logo, g.logoX, g.logoY, g.logoSize, g.logoSize);
  ctx.restore();
  return true;
}

/**
 * 将「白色圆角底板 + 圆角 logo」合成成 PNG data URL，交给二维码库的
 * imageSettings 每次重画时一起绘制，避免事后补画被库重绘擦掉。
 * 跨域图无 CORS 时合成失败返回 null，前端退化为无 logo 二维码。
 */
export function qrBrandOverlayDataUrl(
  logo: CanvasImageSource,
  plateSize: number,
  pixelRatio = 3,
): string | null {
  const g = qrBrandOverlayGeometry(plateSize);
  if (g.plate <= 0) return null;
  if (
    typeof document === 'undefined' ||
    typeof document.createElement !== 'function'
  ) {
    return null;
  }

  const ratio = Number.isFinite(pixelRatio) && pixelRatio > 0 ? pixelRatio : 1;
  const dim = Math.max(1, Math.round(g.plate * ratio));
  const canvas = document.createElement('canvas');
  canvas.width = dim;
  canvas.height = dim;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const scale = dim / g.plate;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  if (!drawQrBrandOverlay(ctx, g.plate, logo)) return null;

  try {
    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}
