/* ============================================================
   inventario.js
   Lógica de la página de Inventario (inventario.html): lista de
   artículos sueltos (con foto opcional) que NO requiere folio de
   vehículo, y firma de quien entrega / quien recibe capturada con
   el dedo o el mouse sobre un <canvas>.
   ============================================================ */

let contadorArticulo = 0;
const firmasDibujadas = { "firma-entrega": false, "firma-recibe": false };

document.addEventListener("DOMContentLoaded", () => {
  precargarFolioInventario();
  agregarArticulo(); // arranca con un artículo vacío para no ver la lista en blanco

  document.getElementById("btn-agregar-articulo").addEventListener("click", () => agregarArticulo());
  document.getElementById("form-inventario").addEventListener("submit", guardarInventarioForm);
  document.getElementById("btn-limpiar-inventario").addEventListener("click", limpiarFormularioInventario);

  configurarLienzoFirma("firma-entrega");
  configurarLienzoFirma("firma-recibe");

  document.querySelectorAll("[data-limpiar-firma]").forEach((boton) => {
    boton.addEventListener("click", () => limpiarFirma(boton.dataset.limpiarFirma));
  });
});

async function precargarFolioInventario() {
  try {
    const respuesta = await API.generarFolioInventario();
    document.getElementById("folio-inventario-preview").textContent = respuesta.folio;
  } catch (err) {
    console.error("No se pudo obtener el folio de inventario:", err);
  }
}

/* ---------------------------------------------------------------
   Artículos (lista dinámica, igual patrón que fallos/reparaciones)
   --------------------------------------------------------------- */

function agregarArticulo() {
  contadorArticulo++;
  const id = contadorArticulo;

  const div = document.createElement("div");
  div.className = "lista-dinamica-item";
  div.dataset.articuloId = id;

  div.innerHTML = `
    <div class="lista-dinamica-item__cabecera">
      <span style="font-weight:600; font-size:13px; color:var(--peltre);">Artículo #${id}</span>
      <button type="button" class="btn-quitar" data-quitar-articulo="${id}">Quitar</button>
    </div>
    <div class="grid-campos" style="margin-bottom: 10px;">
      <div class="campo">
        <label>Nombre del artículo</label>
        <input type="text" class="articulo-nombre" placeholder="Ej. Juego de dados, batería, filtro de aceite…">
      </div>
      <div class="campo campo--dato">
        <label>Cantidad</label>
        <input type="number" class="articulo-cantidad" min="0" step="1" value="1">
      </div>
    </div>
    <div class="campo" style="margin-bottom: 10px;">
      <label>Descripción (opcional)</label>
      <textarea class="articulo-descripcion" rows="2"></textarea>
    </div>
    <label class="foto-slot" style="width: 140px; aspect-ratio: 1;">
      <input type="file" accept="image/*" capture="environment" hidden>
      <span class="nombre">Foto (opcional)</span>
    </label>
  `;

  document.getElementById("lista-articulos").appendChild(div);
  div.querySelector(`[data-quitar-articulo="${id}"]`).addEventListener("click", () => div.remove());

  const slot = div.querySelector(".foto-slot");
  const input = slot.querySelector("input[type=file]");
  input.addEventListener("change", () => {
    const archivo = input.files[0];
    if (!archivo) return;
    let img = slot.querySelector("img.miniatura");
    if (!img) {
      img = document.createElement("img");
      img.className = "miniatura";
      slot.prepend(img);
    }
    img.src = URL.createObjectURL(archivo);
    slot.querySelector("span.nombre").style.display = "none";
  });
}

function recolectarArticulos() {
  return Array.from(document.querySelectorAll("#lista-articulos .lista-dinamica-item"))
    .map((div) => ({
      nombre: div.querySelector(".articulo-nombre").value.trim(),
      descripcion: div.querySelector(".articulo-descripcion").value,
      cantidad: parseInt(div.querySelector(".articulo-cantidad").value, 10) || 0,
      archivo: div.querySelector(".foto-slot input[type=file]").files[0] || null,
    }))
    .filter((a) => a.nombre);
}

/* ---------------------------------------------------------------
   Firmas sobre <canvas> (mouse y touch, vía Pointer Events)
   --------------------------------------------------------------- */

function configurarLienzoFirma(idCanvas) {
  const canvas = document.getElementById(idCanvas);
  const contexto = canvas.getContext("2d");
  let dibujando = false;

  function ajustarTamano() {
    const ratio = window.devicePixelRatio || 1;
    const { width, height } = canvas.getBoundingClientRect();
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    contexto.scale(ratio, ratio);
    contexto.lineWidth = 2.2;
    contexto.lineCap = "round";
    contexto.strokeStyle = "#171B21";
  }
  ajustarTamano();
  window.addEventListener("resize", ajustarTamano);

  function posicion(evento) {
    const rect = canvas.getBoundingClientRect();
    return { x: evento.clientX - rect.left, y: evento.clientY - rect.top };
  }

  canvas.addEventListener("pointerdown", (evento) => {
    dibujando = true;
    firmasDibujadas[idCanvas] = true;
    const { x, y } = posicion(evento);
    contexto.beginPath();
    contexto.moveTo(x, y);
    canvas.setPointerCapture(evento.pointerId);
  });

  canvas.addEventListener("pointermove", (evento) => {
    if (!dibujando) return;
    const { x, y } = posicion(evento);
    contexto.lineTo(x, y);
    contexto.stroke();
  });

  ["pointerup", "pointercancel", "pointerleave"].forEach((evt) =>
    canvas.addEventListener(evt, () => (dibujando = false))
  );
}

function limpiarFirma(idCanvas) {
  const canvas = document.getElementById(idCanvas);
  const contexto = canvas.getContext("2d");
  contexto.clearRect(0, 0, canvas.width, canvas.height);
  firmasDibujadas[idCanvas] = false;
}

function firmaComoArchivo(idCanvas) {
  if (!firmasDibujadas[idCanvas]) return null;
  const canvas = document.getElementById(idCanvas);
  const dataUrl = canvas.toDataURL("image/png");
  // Se envuelve en un objeto compatible con lo que espera api.js para "archivos"
  return dataUrlAArchivoFalso(dataUrl, `${idCanvas}.png`);
}

/** Convierte un dataURL de canvas en un objeto { name, type, _dataUrl } que
 *  api.js puede leer directamente sin pasar por FileReader. */
function dataUrlAArchivoFalso(dataUrl, nombre) {
  return { name: nombre, type: "image/png", _dataUrl: dataUrl };
}

/* ---------------------------------------------------------------
   Guardar
   --------------------------------------------------------------- */

async function guardarInventarioForm(evento) {
  evento.preventDefault();

  const articulos = recolectarArticulos();
  if (!articulos.length) {
    alert("Agrega al menos un artículo con nombre.");
    return;
  }

  const entregaNombre = document.getElementById("entrega-nombre").value.trim();
  const recibeNombre = document.getElementById("recibe-nombre").value.trim();
  const firmaEntrega = firmaComoArchivo("firma-entrega");
  const firmaRecibe = firmaComoArchivo("firma-recibe");

  if (!entregaNombre || !firmaEntrega) {
    alert("Falta el nombre y/o la firma de quien ENTREGA.");
    return;
  }
  if (!recibeNombre || !firmaRecibe) {
    alert("Falta el nombre y/o la firma de quien RECIBE.");
    return;
  }

  const datos = {
    lugar: document.getElementById("inv-lugar").value,
    articulos: articulos,
    entregaNombre: entregaNombre,
    entregaFirma: firmaEntrega,
    recibeNombre: recibeNombre,
    recibeFirma: firmaRecibe,
  };

  const boton = document.getElementById("btn-guardar-inventario");
  boton.disabled = true;
  boton.textContent = "Guardando…";

  try {
    const respuesta = await API.guardarInventario(datos);
    if (respuesta.ok) {
      document.getElementById("folio-inventario-preview").textContent = respuesta.folio;
      const mensajePdf = respuesta.pdf ? `\n\nPDF: ${respuesta.pdf}` : "";
      alert(`Inventario guardado con folio ${respuesta.folio}.${mensajePdf}`);
      limpiarFormularioInventario(true);
      precargarFolioInventario();
    } else {
      alert(respuesta.mensaje || "No se pudo guardar el inventario.");
    }
  } catch (err) {
    console.error(err);
    alert("Ocurrió un error al guardar el inventario.");
  } finally {
    boton.disabled = false;
    boton.textContent = "Generar PDF de inventario";
  }
}

function limpiarFormularioInventario(silencioso) {
  if (!silencioso && !confirm("¿Limpiar todo el formulario de inventario?")) return;

  document.getElementById("inv-lugar").value = "";
  document.getElementById("entrega-nombre").value = "";
  document.getElementById("recibe-nombre").value = "";
  document.getElementById("lista-articulos").innerHTML = "";
  contadorArticulo = 0;
  agregarArticulo();
  limpiarFirma("firma-entrega");
  limpiarFirma("firma-recibe");
}
