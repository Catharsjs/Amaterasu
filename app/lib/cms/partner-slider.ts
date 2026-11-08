export const sliderGeometry = { slots: 6, slotWidth: 170, height: 31, width: 1020 };
// Export at 3x the reference slot size; the header shows six, three or two slots by viewport width.
export const partnerSliderSize = {
  width: sliderGeometry.slotWidth,
  height: sliderGeometry.height,
  sourceWidth: sliderGeometry.slotWidth * 3,
  sourceHeight: sliderGeometry.height * 3,
  ratio: "170:31",
};
