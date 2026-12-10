import "server-only";
import PDFDocument from "pdfkit";
import * as pdfkitModule from "pdfkit";
import Helvetica from "pdfkit/standard-fonts/Helvetica";
import HelveticaBold from "pdfkit/standard-fonts/HelveticaBold";

/**
 * pdfkit loads its standard (AFM) fonts from its package directory at runtime. That works on
 * Node.js, but not once pdfkit is bundled into a Cloudflare Worker, which has no package
 * directory to read from. pdfkit 0.21 ships the same font metrics as JS modules for exactly this
 * case: registering them here means no runtime file access is needed on any platform, and the
 * output is byte-for-byte the same font as before (Helvetica is pdfkit's default).
 *
 * The sRGB ICC profile pdfkit also reads from disk is only used for PDF/A output, which
 * CommerceLab does not produce.
 */
type StdFontRegistrar = (...fonts: unknown[]) => void;
const registerStdFonts =
  (pdfkitModule as unknown as { registerStdFonts?: StdFontRegistrar }).registerStdFonts ??
  (PDFDocument as unknown as { registerStdFonts?: StdFontRegistrar }).registerStdFonts;

if (!registerStdFonts) throw new Error("This pdfkit version does not support registerStdFonts(); pdfkit >= 0.21 is required");
registerStdFonts(Helvetica, HelveticaBold);

export { PDFDocument };
