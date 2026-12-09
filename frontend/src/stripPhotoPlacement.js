export function getStripPhotoPlacement(slotWidth, slotHeight, imageWidth, imageHeight, adjustment) {
  const rotation = adjustment.rotation || 0;
  const quarterTurn = Math.abs(rotation % 180) === 90;
  const rotatedWidth = quarterTurn ? imageHeight : imageWidth;
  const rotatedHeight = quarterTurn ? imageWidth : imageHeight;
  const scale = Math.max(slotWidth / rotatedWidth, slotHeight / rotatedHeight)
    * Math.max(1, adjustment.scale / 100);
  const limitX = Math.max(0, (rotatedWidth * scale - slotWidth) / 2);
  const limitY = Math.max(0, (rotatedHeight * scale - slotHeight) / 2);
  return {
    width: imageWidth * scale,
    height: imageHeight * scale,
    x: Math.max(-limitX, Math.min(limitX, slotWidth * adjustment.x / 100)),
    y: Math.max(-limitY, Math.min(limitY, slotHeight * adjustment.y / 100)),
    rotation,
  };
}
