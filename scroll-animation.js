(() => {
  const FRAME_COUNT = 118;
  const FRAME_DIR = "frames-no-watermark";
  const SMOOTH_SPEED = 10;

  const canvas = document.getElementById("scroll-canvas");
  if (canvas) {
    const ctx = canvas.getContext("2d", { alpha: false });
    const frames = new Array(FRAME_COUNT).fill(null);
    const loaded = new Array(FRAME_COUNT).fill(false);

    let width = 0;
    let height = 0;
    let targetProgress = getAnimationProgress();
    let currentProgress = targetProgress;
    let lastDrawnFrame = -1;
    let rafId = null;
    let lastTime = 0;

    function frameSrc(index) {
      const num = String(index + 1).padStart(3, "0");
      return `${FRAME_DIR}/ezgif-frame-${num}.jpg`;
    }

    function getAnimationProgress() {
      const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
      if (maxScroll <= 0) return 0;
      return Math.min(1, Math.max(0, window.scrollY / maxScroll));
    }

    function resizeCanvas() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = Math.round(window.innerWidth * dpr);
      height = Math.round(window.innerHeight * dpr);
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      targetProgress = getAnimationProgress();
      lastDrawnFrame = -1;
      scheduleRender();
    }

    function findNearestLoaded(index) {
      if (loaded[index]) return frames[index];
      for (let offset = 1; offset < FRAME_COUNT; offset++) {
        if (index - offset >= 0 && loaded[index - offset]) return frames[index - offset];
        if (index + offset < FRAME_COUNT && loaded[index + offset]) return frames[index + offset];
      }
      return null;
    }

    function drawCover(img, alpha) {
      const imgW = img.naturalWidth || img.width;
      const imgH = img.naturalHeight || img.height;
      if (!imgW || !imgH) return;

      const scale = Math.max(width / imgW, height / imgH);
      const drawW = imgW * scale;
      const drawH = imgH * scale;
      const dx = (width - drawW) * 0.5;
      const dy = (height - drawH) * 0.5;

      ctx.globalAlpha = alpha;
      ctx.drawImage(img, dx, dy, drawW, drawH);
    }

    function renderFrame(exactFrame) {
      const baseIndex = Math.min(FRAME_COUNT - 1, Math.max(0, Math.floor(exactFrame)));
      const nextIndex = Math.min(FRAME_COUNT - 1, baseIndex + 1);
      const frac = exactFrame - baseIndex;

      const isExactBaseLoaded = loaded[baseIndex];
      const imgA = isExactBaseLoaded ? frames[baseIndex] : findNearestLoaded(baseIndex);
      if (!imgA) return;

      ctx.globalAlpha = 1;
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, width, height);

      drawCover(imgA, 1);

      if (isExactBaseLoaded && frac > 0.005 && nextIndex !== baseIndex && loaded[nextIndex]) {
        drawCover(frames[nextIndex], frac);
      }

      ctx.globalAlpha = 1;

      // Subtle left & bottom vignette directly on the background frame for clear text readability
      const leftGrad = ctx.createLinearGradient(0, 0, width * 0.72, 0);
      leftGrad.addColorStop(0, "rgba(0, 0, 0, 0.34)");
      leftGrad.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = leftGrad;
      ctx.fillRect(0, 0, width, height);

      const bottomGrad = ctx.createLinearGradient(0, height * 0.55, 0, height);
      bottomGrad.addColorStop(0, "rgba(0, 0, 0, 0)");
      bottomGrad.addColorStop(1, "rgba(0, 0, 0, 0.32)");
      ctx.fillStyle = bottomGrad;
      ctx.fillRect(0, 0, width, height);

      lastDrawnFrame = exactFrame;
    }

    function tick(now) {
      rafId = null;
      if (!lastTime) lastTime = now;
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      const diff = targetProgress - currentProgress;
      if (Math.abs(diff) < 0.00005) {
        currentProgress = targetProgress;
      } else {
        const factor = 1 - Math.exp(-SMOOTH_SPEED * dt);
        currentProgress += diff * factor;
      }

      const exactFrame = currentProgress * (FRAME_COUNT - 1);
      if (Math.abs(exactFrame - lastDrawnFrame) > 0.0005 || lastDrawnFrame === -1) {
        renderFrame(exactFrame);
      }

      if (currentProgress !== targetProgress) {
        rafId = requestAnimationFrame(tick);
      } else {
        lastTime = 0;
      }
    }

    function scheduleRender() {
      if (rafId === null) {
        rafId = requestAnimationFrame(tick);
      }
    }

    function loadFrame(index, highPriority = false) {
      return new Promise((resolve) => {
        const img = new Image();
        if (highPriority && "fetchPriority" in img) {
          img.fetchPriority = "high";
        }
        img.decoding = "async";
        img.src = frameSrc(index);

        const markReady = () => {
          frames[index] = img;
          loaded[index] = true;
          const currentExact = currentProgress * (FRAME_COUNT - 1);
          if (index === 0 || Math.abs(index - currentExact) <= 1.2) {
            lastDrawnFrame = -1;
            scheduleRender();
          }
          resolve();
        };

        img.onload = () => {
          if (typeof img.decode === "function") {
            img.decode().then(markReady, markReady);
          } else {
            markReady();
          }
        };

        img.onerror = () => resolve();
      });
    }

    async function preloadAll() {
      await loadFrame(0, true);

      const concurrency = 8;
      let cursor = 1;

      async function worker() {
        while (cursor < FRAME_COUNT) {
          const idx = cursor++;
          await loadFrame(idx, false);
        }
      }

      const workers = [];
      for (let i = 0; i < concurrency; i++) {
        workers.push(worker());
      }
      await Promise.all(workers);
    }

    window.addEventListener(
      "scroll",
      () => {
        targetProgress = getAnimationProgress();
        scheduleRender();
      },
      { passive: true }
    );

    window.addEventListener("resize", resizeCanvas, { passive: true });

    resizeCanvas();
    preloadAll();
  }

  // Fade-in reveal on scroll
  const revealEls = document.querySelectorAll(".reveal-on-scroll");
  if ("IntersectionObserver" in window) {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12 }
    );
    revealEls.forEach((el) => observer.observe(el));
  } else {
    revealEls.forEach((el) => el.classList.add("is-visible"));
  }

  // Mobile menu toggle
  const menuToggle = document.getElementById("menu-toggle");
  const mobileMenu = document.getElementById("mobile-menu");
  if (menuToggle && mobileMenu) {
    menuToggle.addEventListener("click", () => {
      const isOpen = mobileMenu.classList.toggle("open");
      menuToggle.setAttribute("aria-expanded", String(isOpen));
    });
  }

  // Simple mailto contact form handler
  const contactForm = document.getElementById("contact-form");
  const formStatus = document.getElementById("form-status");
  if (contactForm && formStatus) {
    contactForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const name = document.getElementById("sender-name").value.trim();
      const email = document.getElementById("sender-email").value.trim();
      const message = document.getElementById("sender-message").value.trim();
      const subject = encodeURIComponent(`Portfolio Inquiry from ${name}`);
      const body = encodeURIComponent(`Name: ${name}\nEmail: ${email}\n\n${message}`);
      formStatus.textContent = "Opening your email client...";
      window.location.href = `mailto:21519santhoshraj.g@gmail.com?subject=${subject}&body=${body}`;
    });
  }
})();
