// pdfkit >= 0.21 publishes its standard font metrics as modules; @types/pdfkit does not describe them yet.
declare module "pdfkit/standard-fonts/Helvetica" {
  const font: { name: string };
  export default font;
}
declare module "pdfkit/standard-fonts/HelveticaBold" {
  const font: { name: string };
  export default font;
}
