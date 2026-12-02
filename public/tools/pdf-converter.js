"use strict";

import * as pdfjsLib from "/vendor/pdfjs/pdf.mjs";

const maxFileSize = 50 * 1024 * 1024;
const maxImageCount = 20;
const maxPdfPages = 100;
const maxImageDimension = 2400;
const outputUrls = new Map();

document.addEventListener("DOMContentLoaded", function () {
  const imageTab = document.getElementById("images-tab");
  const pdfTab = document.getElementById("pdf-tab");
  const imagePanel = document.getElementById("images-panel");
  const pdfPanel = document.getElementById("pdf-panel");
  const imageFilesInput = document.getElementById("image-files");
  const pdfFileInput = document.getElementById("pdf-file");
  const imageStatus = document.getElementById("image-status");
  const pdfStatus = document.getElementById("pdf-status");
  const imageResults = document.getElementById("image-results");
  const pdfResults = document.getElementById("pdf-results");
  const makePdfButton = document.getElementById("make-pdf");
  const makeImagesButton = document.getElementById("make-images");

  if (!window.jspdf || !window.jspdf.jsPDF) {
    setStatus(imageStatus, "The converter library could not be loaded. Reload the page and try again.", true);
    setStatus(pdfStatus, "The converter library could not be loaded. Reload the page and try again.", true);
    makePdfButton.disabled = true;
    makeImagesButton.disabled = true;
    return;
  }

  pdfjsLib.GlobalWorkerOptions.workerSrc = "/vendor/pdfjs/pdf.worker.mjs";

  function showPanel(activeTab) {
    const showImages = activeTab === imageTab;
    imageTab.setAttribute("aria-selected", String(showImages));
    pdfTab.setAttribute("aria-selected", String(!showImages));
    imageTab.tabIndex = showImages ? 0 : -1;
    pdfTab.tabIndex = showImages ? -1 : 0;
    imagePanel.hidden = !showImages;
    pdfPanel.hidden = showImages;
  }

  imageTab.addEventListener("click", function () {
    showPanel(imageTab);
  });
  pdfTab.addEventListener("click", function () {
    showPanel(pdfTab);
  });
  [imageTab, pdfTab].forEach(function (tab) {
    tab.addEventListener("keydown", function (event) {
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        const nextTab = tab === imageTab ? pdfTab : imageTab;
        showPanel(nextTab);
        nextTab.focus();
      }
    });
  });

  makePdfButton.addEventListener("click", convertImagesToPdf);
  makeImagesButton.addEventListener("click", convertPdfToImages);

  async function convertImagesToPdf() {
    const files = Array.from(imageFilesInput.files || []);
    clearResults(imageResults);
    setStatus(imageStatus, "");

    if (files.length === 0) {
      setStatus(imageStatus, "Choose at least one JPG, PNG, or WebP image.", true);
      return;
    }
    if (files.length > maxImageCount) {
      setStatus(imageStatus, "Choose no more than " + maxImageCount + " images.", true);
      return;
    }
    if (files.some(function (file) { return file.size > maxFileSize; }) ||
        files.reduce(function (total, file) { return total + file.size; }, 0) > maxFileSize) {
      setStatus(imageStatus, "The combined image size must be 50 MB or less.", true);
      return;
    }
    if (files.some(function (file) {
      return !["image/jpeg", "image/png", "image/webp"].includes(file.type);
    })) {
      setStatus(imageStatus, "One or more files are not JPG, PNG, or WebP images.", true);
      return;
    }

    setBusy(makePdfButton, true, "Creating PDF...");
    try {
      let documentPdf = null;
      for (let index = 0; index < files.length; index += 1) {
        setStatus(imageStatus, "Adding image " + (index + 1) + " of " + files.length + "...");
        const canvas = await loadImageCanvas(files[index]);
        const pageWidth = 595.28;
        const pageHeight = 841.89;
        const margin = 24;
        const scale = Math.min(
          (pageWidth - margin * 2) / canvas.width,
          (pageHeight - margin * 2) / canvas.height
        );
        const width = canvas.width * scale;
        const height = canvas.height * scale;
        const format = canvas.toDataURL("image/jpeg", 0.92);

        if (!documentPdf) {
          documentPdf = new window.jspdf.jsPDF({ unit: "pt", format: "a4", compress: true });
        } else {
          documentPdf.addPage("a4", "portrait");
        }
        documentPdf.addImage(format, "JPEG", (pageWidth - width) / 2, (pageHeight - height) / 2, width, height, undefined, "FAST");
      }

      const blob = documentPdf.output("blob");
      const filename = getBaseName(files[0].name) + (files.length > 1 ? "-images" : "") + ".pdf";
      addDownload(imageResults, blob, filename, "Download " + filename);
      setStatus(imageStatus, "Your PDF is ready. The original image order was preserved.");
    } catch (error) {
      setStatus(imageStatus, "Could not convert these images. Try different files or smaller images.", true);
      console.error("Image-to-PDF conversion failed:", error);
    } finally {
      setBusy(makePdfButton, false, "Convert images to PDF");
    }
  }

  async function convertPdfToImages() {
    const file = pdfFileInput.files && pdfFileInput.files[0];
    clearResults(pdfResults);
    setStatus(pdfStatus, "");

    if (!file) {
      setStatus(pdfStatus, "Choose a PDF file to convert.", true);
      return;
    }
    if (file.size > maxFileSize) {
      setStatus(pdfStatus, "Choose a PDF file no larger than 50 MB.", true);
      return;
    }
    if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
      setStatus(pdfStatus, "Choose a valid PDF file.", true);
      return;
    }

    setBusy(makeImagesButton, true, "Converting pages...");
    try {
      const documentPdf = await pdfjsLib.getDocument({
        data: new Uint8Array(await file.arrayBuffer())
      }).promise;
      if (documentPdf.numPages > maxPdfPages) {
        throw new Error("This PDF has more than " + maxPdfPages + " pages.");
      }

      const format = document.getElementById("image-format").value;
      for (let pageNumber = 1; pageNumber <= documentPdf.numPages; pageNumber += 1) {
        setStatus(pdfStatus, "Converting page " + pageNumber + " of " + documentPdf.numPages + "...");
        const page = await documentPdf.getPage(pageNumber);
        const baseViewport = page.getViewport({ scale: 1 });
        const scale = Math.min(1.5, maxImageDimension / Math.max(baseViewport.width, baseViewport.height));
        const viewport = page.getViewport({ scale: scale });
        const canvas = document.createElement("canvas");
        const context = canvas.getContext("2d");
        if (!context) {
          throw new Error("Your browser could not create an image canvas.");
        }
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        context.fillStyle = "#ffffff";
        context.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvasContext: context, viewport: viewport }).promise;

        const blob = await canvasToBlob(canvas, format === "jpeg" ? "image/jpeg" : "image/png");
        const extension = format === "jpeg" ? "jpg" : "png";
        const filename = getBaseName(file.name) + "-page-" + String(pageNumber).padStart(3, "0") + "." + extension;
        addDownload(pdfResults, blob, filename, "Download " + filename);
        canvas.width = 0;
        canvas.height = 0;
        page.cleanup();
      }
      const pageCount = documentPdf.numPages;
      await documentPdf.cleanup();
      setStatus(pdfStatus, "Converted " + pageCount + " page" + (pageCount === 1 ? "" : "s") + ". Download each image below.");
    } catch (error) {
      clearResults(pdfResults);
      setStatus(pdfStatus, error.message || "Could not convert this PDF. Check that the file is valid and try again.", true);
      console.error("PDF-to-image conversion failed:", error);
    } finally {
      setBusy(makeImagesButton, false, "Convert PDF to images");
    }
  }

  function loadImageCanvas(file) {
    return new Promise(function (resolve, reject) {
      const imageUrl = URL.createObjectURL(file);
      const image = new Image();
      image.onload = function () {
        URL.revokeObjectURL(imageUrl);
        if (!image.naturalWidth || !image.naturalHeight) {
          reject(new Error("The selected image is empty."));
          return;
        }
        const scale = Math.min(1, maxImageDimension / Math.max(image.naturalWidth, image.naturalHeight));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
        const context = canvas.getContext("2d");
        if (!context) {
          reject(new Error("Your browser could not create an image canvas."));
          return;
        }
        context.fillStyle = "#ffffff";
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        resolve(canvas);
      };
      image.onerror = function () {
        URL.revokeObjectURL(imageUrl);
        reject(new Error("The selected image could not be decoded."));
      };
      image.src = imageUrl;
    });
  }

  function canvasToBlob(canvas, type) {
    return new Promise(function (resolve, reject) {
      canvas.toBlob(function (blob) {
        if (blob) {
          resolve(blob);
        } else {
          reject(new Error("The browser could not export this page."));
        }
      }, type, 0.92);
    });
  }

  function addDownload(container, blob, filename, label) {
    const url = URL.createObjectURL(blob);
    if (!outputUrls.has(container)) {
      outputUrls.set(container, []);
    }
    outputUrls.get(container).push(url);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.textContent = label;
    container.appendChild(link);
  }

  function clearResults(container) {
    container.replaceChildren();
    (outputUrls.get(container) || []).forEach(function (url) {
      URL.revokeObjectURL(url);
    });
    outputUrls.delete(container);
  }

  function setStatus(element, message, isError) {
    element.textContent = message;
    element.classList.toggle("error", Boolean(isError));
  }

  function setBusy(button, busy, label) {
    button.disabled = busy;
    button.textContent = label;
  }

  function getBaseName(filename) {
    const basename = filename.replace(/\.[^.]+$/, "");
    return basename.replace(/[^a-z0-9_-]+/gi, "-").replace(/^-+|-+$/g, "") || "converted-file";
  }

  window.addEventListener("beforeunload", function () {
    outputUrls.forEach(function (urls) {
      urls.forEach(function (url) {
        URL.revokeObjectURL(url);
      });
    });
  });
});
