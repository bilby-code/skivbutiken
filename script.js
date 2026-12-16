// Skivback: scrolla för att bläddra. Omslagen faller framåt ett i taget.
window.addEventListener("load", () => {

	if (!location.hash && document.querySelector("#page1")) {
		location.hash = "#page1";
	}

	const scroller = document.querySelector(".tile-scroller");
	if (!scroller) return;

	const tiles = [...scroller.querySelectorAll(".tile")];
	const last = tiles.length - 1;
	const max = tiles.length; // max = alla omslag har fallit fram
	// Start: alla omslag utom det främsta har fallit framåt. Scrolla nedåt för att fälla resterande ett i taget.
	let target = 1;
	let current = 1;
	let snapTimer;

	// Sätt djup (--d) och fallhöjd (--f) för varje omslag utifrån aktuell position
	function render() {
		tiles.forEach((tile, i) => {
			const offset = i - current;
			const fall = Math.min(Math.max(-offset, 0), 1);
			tile.style.setProperty("--d", Math.max(offset, 0));
			tile.style.setProperty("--f", fall);
			// --e: hur långt fram i högen av redan bläddrade skivor omslaget ligger
			tile.style.setProperty("--e", Math.max(-offset - 1, 0));
			// bläddrade skivor ligger framför, äldst längst fram
			tile.style.zIndex = offset < 0 ? 100 + last - i : last - i;
		});
	}

	function animate() {
		current += (target - current) * 0.15;
		if (Math.abs(target - current) < 0.001) current = target;
		render();
		if (current !== target) requestAnimationFrame(animate);
	}

	scroller.addEventListener("wheel", e => {
		e.preventDefault();
		target = Math.min(Math.max(target - e.deltaY / 200, 0), max);
		requestAnimationFrame(animate);

		// landa på helt omslag när man slutat scrolla
		clearTimeout(snapTimer);
		snapTimer = setTimeout(() => {
			target = Math.round(target);
			requestAnimationFrame(animate);
		}, 150);
	}, { passive: false });

	// Klick 1: omslaget hoppar upp lite. Klick 2: det glider ut till höger. Klick 3: gå till sidan.
	// Capture-fasen används så att navigeringen i plugins/script.js inte körs vid första klicket.
	function pick(tile) {
		tiles.forEach(t => {
			t.classList.toggle("picked", t === tile);
			t.classList.remove("out");
		});
	}

	scroller.addEventListener("click", e => {
		const tile = e.target.closest(".tile");
		if (!tile) {
			pick(null);
			return;
		}
		if (tile.classList.contains("out")) {
			// tredje klicket: gå till sidan, spela Stinger-17 (gubbens replik om skivan)
			if (window.waxml) waxml.trig("#Stinger-17");
			return;
		}
		e.preventDefault();
		e.stopPropagation();
		if (tile.classList.contains("picked")) {
			tile.classList.add("out");
		} else {
			pick(tile);
		}
	}, true);

	// scrolla eller lämna sidan lägger tillbaka omslaget i backen
	scroller.addEventListener("wheel", () => pick(null));
	window.addEventListener("hashchange", () => pick(null));

	render();
});


// Skivspelare på page4: ljudet och skivan accelererar/bromsar tillsammans.
window.addEventListener("load", () => {

	const player = document.querySelector(".turntable");
	const button = document.querySelector("[data-turntable-toggle]");
	const record = player && player.querySelector(".record");
	if (!player || !button || !record) return;

	// Låt och skivetikett väljs i skivbacken (data-track/data-label på omslagen)
	const track = new Audio("audio/bilbylåt_mono.mp3");
	track.preload = "auto";
	track.preservesPitch = false;

	function selectRecord(tile) {
		if (!tile) return;
		const src = tile.dataset.track;
		const label = tile.dataset.label;
		if (src && track.getAttribute("src") !== src) {
			track.src = src;
			track.load();
		}
		if (label) {
			record.style.backgroundImage = `url("${label}")`;
		}
	}

	// Klick på ett omslag i backen väljer skivans låt och etikett
	document.querySelectorAll(".tile-scroller .tile").forEach(tile => {
		tile.addEventListener("click", () => selectRecord(tile));
	});

	// Vinylknaster: spelas separat under uppspelningen, påverkas inte av
	// hastighetsramperna utan loopar i normal takt tills man stoppar skivan
	const crackle = new Audio("audio/vinylknaster.wav");
	crackle.preload = "auto";
	crackle.loop = true;

	const spinDuration = 3200;
	const secondsPerRevolution = 1.8;
	const minimumRate = 0.25;
	// 45-knappen sänker tempot till 75 %, klick igen växlar tillbaka
	let speedFactor = 1;
	const spin = record.animate(
		[{ transform: "rotate(0deg)" }, { transform: "rotate(360deg)" }],
		{ duration: spinDuration, iterations: Infinity }
	);
	spin.pause();

	let playbackRequested = false;
	let playbackRequest = 0;
	let rampFrame = 0;
	let scrubbing = false;
	let activePointerId = null;
	let resumeAfterScrub = false;
	let previousPointerAngle = 0;
	let previousScrubTime = 0;
	let recordAngle = 0;
	let scrubPauseTimer = 0;

	function setPlaybackRate(rate) {
		track.playbackRate = rate;
		spin.playbackRate = rate;
	}

	function rampTo(targetRate, duration, onComplete) {
		if (rampFrame) cancelAnimationFrame(rampFrame);
		const startRate = track.playbackRate;
		const startTime = performance.now();

		function step(now) {
			const progress = Math.min((now - startTime) / duration, 1);
			setPlaybackRate(startRate + (targetRate - startRate) * progress);
			if (progress < 1) {
				rampFrame = requestAnimationFrame(step);
			} else {
				rampFrame = 0;
				onComplete?.();
			}
		}

		rampFrame = requestAnimationFrame(step);
	}

	function clearPlayingState() {
		player.classList.remove("arm-down", "spinning");
		spin.pause();
	}

	function startPlayback() {
		const request = ++playbackRequest;
		playbackRequested = true;
		player.classList.add("arm-down", "spinning");
		if (track.ended) track.currentTime = 0;

		setPlaybackRate(minimumRate);
		spin.play();
		// ljudet startar 1,5 s efter klicket, när nålen hunnit landa
		setTimeout(() => {
			if (request !== playbackRequest || !playbackRequested) return;
			crackle.currentTime = 0;
			crackle.play().catch(error => {
				console.error("Kunde inte spela vinylknaster.wav:", error);
			});
			track.play().then(() => {
				if (request === playbackRequest && playbackRequested) {
					rampTo(speedFactor, 700);
				}
			}).catch(error => {
				if (error.name !== "AbortError") {
					console.error("Kunde inte spela bilbylåt_mono.mp3:", error);
				}
				if (request !== playbackRequest) return;
				playbackRequested = false;
				if (rampFrame) cancelAnimationFrame(rampFrame);
				rampFrame = 0;
				track.pause();
				setPlaybackRate(1);
				clearPlayingState();
			});
		}, 1500);
	}

	function stopPlayback() {
		const request = ++playbackRequest;
		playbackRequested = false;
		crackle.pause();
		rampTo(minimumRate, 500, () => {
			if (request !== playbackRequest || playbackRequested) return;
			track.pause();
			setPlaybackRate(1);
			clearPlayingState();
		});
	}

	function pointerAngle(event) {
		const bounds = record.getBoundingClientRect();
		const centerX = bounds.left + bounds.width / 2;
		const centerY = bounds.top + bounds.height / 2;
		return Math.atan2(event.clientY - centerY, event.clientX - centerX);
	}

	function startScrubbing(event) {
		if (event.button !== 0) return;
		if (!Number.isFinite(track.duration) || track.duration <= 0) {
			console.warn("Det går inte att skrubba innan ljudfilens metadata har laddats.");
			return;
		}

		event.preventDefault();
		scrubbing = true;
		activePointerId = event.pointerId;
		resumeAfterScrub = playbackRequested;
		if (resumeAfterScrub) {
			playbackRequest++;
			if (rampFrame) cancelAnimationFrame(rampFrame);
			rampFrame = 0;
			// bromsa ner ljud och rotation snabbt, som när skivan stannar av att man tar i den
			rampTo(0, 250, () => {
				if (!scrubbing) return;
				track.pause();
				spin.pause();
			});
		}
		previousPointerAngle = pointerAngle(event);
		previousScrubTime = performance.now();
		recordAngle = (Number(spin.currentTime) || 0) / spinDuration * Math.PI * 2;
		player.classList.add("scrubbing");
		record.setPointerCapture(event.pointerId);
	}

	function scrub(event) {
		if (!scrubbing || event.pointerId !== activePointerId) return;

		const angle = pointerAngle(event);
		let delta = angle - previousPointerAngle;
		if (delta > Math.PI) delta -= Math.PI * 2;
		if (delta < -Math.PI) delta += Math.PI * 2;
		previousPointerAngle = angle;

		// pitch följer draghastigheten: varv per sekund i förhållande till normalt varvtal
		const now = performance.now();
		const dt = Math.max(now - previousScrubTime, 1);
		previousScrubTime = now;
		const rate = (delta / (Math.PI * 2)) / (dt / 1000) * secondsPerRevolution;
		setPlaybackRate(Math.max(-4, Math.min(4, rate)));
		// spela kort medan man drar så att pitcheffekten hörs, pausa när skivan står still
		if (resumeAfterScrub && track.paused) track.play().catch(() => {});
		clearTimeout(scrubPauseTimer);
		scrubPauseTimer = setTimeout(() => {
			if (scrubbing) track.pause();
		}, 120);

		recordAngle += delta;
		spin.currentTime = recordAngle / (Math.PI * 2) * spinDuration;
		track.currentTime = Math.max(
			0,
			Math.min(track.duration, track.currentTime + delta / (Math.PI * 2) * secondsPerRevolution)
		);
	}

	function finishScrubbing(event) {
		if (!scrubbing || event.pointerId !== activePointerId) return;

		scrubbing = false;
		activePointerId = null;
		clearTimeout(scrubPauseTimer);
		player.classList.remove("scrubbing");
		if (record.hasPointerCapture(event.pointerId)) {
			record.releasePointerCapture(event.pointerId);
		}

		if (resumeAfterScrub && playbackRequested) {
			setPlaybackRate(speedFactor);
			spin.play();
			track.play().catch(error => {
				console.error("Kunde inte återuppta uppspelningen efter skrubbning:", error);
			});
		} else {
			track.pause();
			setPlaybackRate(1);
		}
		resumeAfterScrub = false;
	}

	// Start: Snapshot-5 (B fortsätter spela i bakgrunden). Stop: Snapshot-4.
	button.addEventListener("click", () => {
		if (playbackRequested) {
			stopPlayback();
			window.recallSnapshot?.("Snapshot-4");
		} else {
			startPlayback();
			window.recallSnapshot?.("Snapshot-5");
		}
	});

	// 45-knappen: växla mellan normalt tempo och 75 %.
	// Första klicket triggar dessutom Stinger-15 (gubbens replik om skivspelaren).
	const speed45 = document.querySelector(".speed-45");
	if (speed45) {
		let stinger15Triggad = false;
		speed45.addEventListener("click", () => {
			speedFactor = speedFactor === 1 ? 0.75 : 1;
			if (playbackRequested && !scrubbing) {
				setPlaybackRate(speedFactor);
			}
			if (!stinger15Triggad && window.waxml) {
				stinger15Triggad = true;
				waxml.trig("#Stinger-15");
			}
		});
	}

	record.addEventListener("pointerdown", startScrubbing);
	record.addEventListener("pointermove", scrub);
	record.addEventListener("pointerup", finishScrubbing);
	record.addEventListener("pointercancel", finishScrubbing);
	track.addEventListener("ended", () => {
		playbackRequested = false;
		playbackRequest++;
		crackle.pause();
		if (rampFrame) cancelAnimationFrame(rampFrame);
		rampFrame = 0;
		setPlaybackRate(1);
		clearPlayingState();
	});
	track.addEventListener("error", () => {
		console.error("Kunde inte läsa ljudfilen:", track.getAttribute("src"), track.error);
	});

	// lämna sidan stoppar skivspelaren
	window.addEventListener("hashchange", () => {
		if (location.hash !== "#page4" && playbackRequested) stopPlayback();
	});
});


// Texten på första sidan fadear ut när sektion A startar
window.addEventListener("load", () => {
	const text = document.querySelector(".outside-text");
	if (text) {
		text.addEventListener("click", () => {
			const fadeText = () => {
				text.classList.add("faded");
				// glowen på dörren startar när texten har tonat ut (transition 800 ms)
				setTimeout(() => text.closest("section").classList.add("door-revealed"), 800);
			};
			if (window.waxml) {
				waxml.addEventListener(".A", fadeText, { once: true });
			} else {
				fadeText();
			}
		}, { once: true });
	}
});


// Ljud (WAXML): gatan -> skivbutiken -> skivbacken
window.addEventListener("load", () => {

	const text = document.querySelector(".outside-text");
	const door = document.querySelector(".outside-link");
	if (!window.waxml) return;

	// Sant när man kommit tillbaka till butiken från skivbacken (sektion C spelas då)
	let returnedFromCrate = false;
	// Antal gånger gubben klickats i C-läget; styr var1-stegen när Stinger-18 spelat klart
	let stinger18Clicks = 0;

	// Klick på texten: sektion D (fillen) spelas först och A triggas direkt efter
	// med var1 = 0. Ambient utomhus startar också. Snapshot-1 är utgångsläget utanför butiken.
	if (text) {
		text.addEventListener("click", () => {
			// A ska börja när D:s fill spelat klart. Ramverkets "section-trig"-event
			// bär D:s verkliga starttid (detail.time), så trigga A strax efter den.
			waxml.addEventListener("section-trig", e => {
				if (e.detail?.section?.idString !== "Section-D") return;
				const ctx = waxml._ctx;
				const delay = ctx ? Math.max((e.detail.time - ctx.currentTime) * 1000 + 50, 50) : 700;
				setTimeout(() => waxml.trig(".A"), delay);
			}, { once: true });

			waxml.trig(".D");
			waxml.setVariable("var1", 0);

			waxml.trig("#AmbientAudio-1");
			recallSnapshot("Snapshot-1");
			// noderna kan skapas först när ljudet startat, så sätt om efter en kort stund
			setTimeout(() => recallSnapshot("Snapshot-1"), 100);
		}, { once: true });
	}

	// waxml.trig("#Snapshot-3") fungerar inte här: ramverkets Snapshot stöder bara
	// variabler utan selector. Därför körs snapshotens set-kommandon direkt mot ljudnoderna,
	// med en krossfade: numeriska parametrar rampas linjärt från nuvarande värde till snapshotens
	// värde. Icke-numeriska (filtertyp) byts mitt i övergången.
	// Längden är Mixerns transitionTime x 3 (i WAXML är den en tidskonstant, ca 95 % efter 3x).
	function parseValue(raw) {
		const db = raw.match(/^(-?\d+(\.\d+)?)\s*dB$/i);
		if (db) return Math.pow(10, parseFloat(db[1]) / 20);
		if (/^-?\d+(\.\d+)?$/.test(raw)) return parseFloat(raw);
		return raw;
	}

	function recallSnapshot(id) {
		if (!waxml._xml) return;
		const snapshot = waxml._xml.querySelector(`#${id}`);
		if (!snapshot) return;
		const mixer = snapshot.parentElement;
		const ms = parseFloat(mixer.getAttribute("transitionTime")) || 500;
		const fade = (ms * 3) / 1000;
		const ctx = waxml._ctx;
		const now = ctx.currentTime;

		[...snapshot.children].forEach(cmd => {
			const target = waxml._xml.querySelector(cmd.getAttribute("selector"));
			const variable = cmd.getAttribute("variable");
			const node = target && target.obj && target.obj._node;
			if (!node) return;
			let value = parseValue(cmd.getAttribute("value"));
			const param = node[variable];

			if (param instanceof AudioParam && typeof value === "number") {
				// gain på filter är i dB, gain på vanliga GainNode anges linjärt
				if (variable === "gain" && node instanceof BiquadFilterNode) {
					const raw = cmd.getAttribute("value");
					value = /dB$/i.test(raw) ? parseFloat(raw) : value;
				}
				param.cancelScheduledValues(now);
				param.setValueAtTime(param.value, now);
				param.linearRampToValueAtTime(value, now + fade);
			} else {
				setTimeout(() => { node[variable] = value; }, (fade * 1000) / 2);
			}
		});
	}

	// Gör recallSnapshot tillgänglig för andra load-hanterare (t.ex. skivspelaren)
	window.recallSnapshot = recallSnapshot;

	function applyDefaultSnapshotForLocation() {
		if (location.hash === "#page1" || location.hash === "#page2") {
			recallSnapshot("Snapshot-1");
		}
	}

	const configuredStingers = new Set();
	function configureStingerSnapshots() {
		const stingers = waxml.musicEngine?.defaultInstance?.stingers;
		if (!stingers) return;

		["Stinger-2", "Stinger-4", "Stinger-5", "Stinger-18"].forEach(id => {
			if (configuredStingers.has(id)) return;
			const stinger = stingers.find(item => item.parameters.id === id);
			if (!stinger) {
				console.error(`Could not find ${id} to configure its snapshots.`);
				return;
			}

			const onStart = stinger.callBackOnStart;
			const onFinish = stinger.callBackOnFinish;
			stinger.callBackOnStart = (...args) => {
				recallSnapshot("Snapshot-3");
				onStart?.apply(stinger, args);
			};
			stinger.callBackOnFinish = (...args) => {
				recallSnapshot("Snapshot-1");
				if (id === "Stinger-5") waxml.setVariable("var1", 0.7);
				// Stinger-18 (i C-läget): var1 höjs först när repliken spelat klart
				if (id === "Stinger-18") waxml.setVariable("var1", Math.min(stinger18Clicks * 0.5, 1));
				onFinish?.apply(stinger, args);
			};
			configuredStingers.add(id);
		});

		// Stinger-16 (gubbens första replik): Snapshot-3 och glöd på skivbacken
		// under uppspelningen, var1 -> 1 när stingern spelat färdigt
		if (!configuredStingers.has("Stinger-16")) {
			const stinger = stingers.find(item => item.parameters.id === "Stinger-16");
			if (!stinger) {
				console.error("Could not find Stinger-16 to configure its callback.");
			} else {
				const onStart = stinger.callBackOnStart;
				const onFinish = stinger.callBackOnFinish;
				stinger.callBackOnStart = (...args) => {
					recallSnapshot("Snapshot-3");
					document.querySelector(".storefront-page")?.classList.add("crate-glow-on");
					onStart?.apply(stinger, args);
				};
				stinger.callBackOnFinish = (...args) => {
					recallSnapshot("Snapshot-1");
					waxml.setVariable("var1", 1);
					onFinish?.apply(stinger, args);
				};
				configuredStingers.add("Stinger-16");
			}
		}

		applyDefaultSnapshotForLocation();
	}

	waxml.addEventListener("inited", configureStingerSnapshots, { once: true });
	if (waxml._xml) configureStingerSnapshots();

	// Snapshot-1 är grundläget utanför och inne i butiken.
	window.addEventListener("hashchange", () => {
		applyDefaultSnapshotForLocation();
	});

	// Klick på dörren: byt ambient och vänta minst två sekunder innan Stinger-2.
	// Stinger-2 ligger i sektion A och kan bara spelas när A är aktuell sektion.
	// Hinner man in i butiken medan D:s fill fortfarande spelas väntar triggningen
	// på att A tar över (ramverket skickar eventet ".A" när sektionen startar,
	// samma mekanism som data-waxml-click-wait använder).
	if (door) {
		door.addEventListener("click", () => {
			waxml.stop("#AmbientAudio-1");
			waxml.trig("#AmbientAudio-2");

			const engine = waxml.musicEngine?.defaultInstance;
			if (engine?.currentSection?.idString === "Section-A" || engine?.playing) {
				setTimeout(() => {
					const delayedEngine = waxml.musicEngine?.defaultInstance;
					if (delayedEngine?.currentSection?.idString === "Section-A") {
						waxml.trig("#Stinger-2");
					} else if (delayedEngine?.playing) {
						waxml.addEventListener(".A", () => waxml.trig("#Stinger-2"), { once: true });
					}
				}, 2000);
			}
		});
	}

	// Klick på gubben: första gången Stinger-16 (var1 -> 1 när den spelat färdigt,
	// se configureStingerSnapshots), andra gången och framåt Stinger-4.
	// Efter återkomst från skivbacken triggas istället Stinger-18, och varje klick
	// höjer var1 när stingern spelat klart: första gången till 0.5, andra till 1.
	const shopkeeper = document.querySelector(".shopkeeper-hit");
	if (shopkeeper) {
		let shopkeeperClicks = 0;
		shopkeeper.addEventListener("click", () => {
			if (returnedFromCrate) {
				stinger18Clicks++;
				waxml.trig("#Stinger-18");
			} else {
				shopkeeperClicks++;
				waxml.trig(shopkeeperClicks === 1 ? "#Stinger-16" : "#Stinger-4");
			}
		});
	}

	// Tillbaka från skivbacken: sektion C triggas (se index.html) och var1 -> 0
	const crateBack = document.querySelector(".crate-page .crate-back-button");
	if (crateBack) {
		crateBack.addEventListener("click", () => {
			returnedFromCrate = true;
			waxml.setVariable("var1", 0);
		});
	}

	// Rampar var1 mjukt mot målvärdet istället för att hoppa direkt
	let var1RampFrame = 0;
	function rampVar1(target, duration = 1200) {
		if (!waxml._xml) return;
		if (var1RampFrame) cancelAnimationFrame(var1RampFrame);
		const start = Number(waxml.getVariable?.("var1")) || 0;
		const startTime = performance.now();

		function step(now) {
			const progress = Math.min((now - startTime) / duration, 1);
			waxml.setVariable("var1", start + (target - start) * progress);
			if (progress < 1) {
				var1RampFrame = requestAnimationFrame(step);
			} else {
				var1RampFrame = 0;
			}
		}

		var1RampFrame = requestAnimationFrame(step);
	}

	function setVar1ForLocation() {
		if (!waxml._xml) return;
		if (location.hash === "#page1") {
			rampVar1(0);
		} else if (location.hash === "#page2") {
			// var1 är 0 när man kommit tillbaka från skivbacken (sektion C spelas då)
			rampVar1(returnedFromCrate ? 0 : 0.5);
		}
	}

	waxml.addEventListener("inited", setVar1ForLocation, { once: true });
	window.addEventListener("hashchange", setVar1ForLocation);
	setVar1ForLocation();

});


// Stinger-1 (skivbladder) när man scrollar eller klickar på skivorna i skivbacken
window.addEventListener("load", () => {
	const scroller = document.querySelector(".tile-scroller");
	if (!scroller || !window.waxml) return;

	let last = 0;
	function flip() {
		const now = performance.now();
		if (now - last < 200) return; // wheel ger många händelser, begränsa
		last = now;
		waxml.trig("#Stinger-1");
	}

	scroller.addEventListener("wheel", flip, { passive: true });
	scroller.addEventListener("click", e => {
		if (e.target.closest(".tile")) flip();
	}, true);
});
