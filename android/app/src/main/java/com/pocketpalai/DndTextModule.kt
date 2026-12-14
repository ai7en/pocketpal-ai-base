package com.pocketpal

import android.net.Uri
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.module.annotations.ReactModule
import com.pocketpal.specs.NativeDndTextSpec
import com.tom_roush.pdfbox.android.PDFBoxResourceLoader
import com.tom_roush.pdfbox.io.MemoryUsageSetting
import com.tom_roush.pdfbox.pdmodel.PDDocument
import com.tom_roush.pdfbox.text.PDFTextStripper
import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.nio.ByteBuffer
import java.nio.charset.CharacterCodingException
import java.nio.charset.Charset
import java.nio.charset.CodingErrorAction
import java.util.concurrent.Executors

/** The game's native part: reading adventures from files and making sounds. */
@ReactModule(name = NativeDndTextSpec.NAME)
class DndTextModule(reactContext: ReactApplicationContext) : NativeDndTextSpec(reactContext) {

  private val executor = Executors.newSingleThreadExecutor()
  private val sounds = DndSounds()

  override fun playDice() {
    executor.execute { sounds.playDice() }
  }

  override fun setAmbience(kind: String) {
    executor.execute { sounds.setAmbience(kind) }
  }

  override fun extractText(uri: String, promise: Promise) {
    executor.execute {
      try {
        val stream = reactApplicationContext.contentResolver.openInputStream(Uri.parse(uri))
            ?: throw IllegalStateException("Файл не открывается")
        stream.buffered().use { input ->
          input.mark(8)
          val head = ByteArray(5)
          val read = input.read(head)
          input.reset()
          val isPdf = read == 5 && String(head, Charsets.US_ASCII) == "%PDF-"
          promise.resolve(if (isPdf) readPdf(input) else readText(input))
        }
      } catch (e: Throwable) {
        promise.reject("dnd_text", e.message ?: e.javaClass.simpleName, e)
      }
    }
  }

  private fun readPdf(input: InputStream): String {
    PDFBoxResourceLoader.init(reactApplicationContext)
    PDDocument.load(input, MemoryUsageSetting.setupTempFileOnly()).use { document ->
      val stripper = PDFTextStripper()
      val text = StringBuilder()
      var page = 1
      while (page <= document.numberOfPages && text.length < MAX_CHARS) {
        stripper.startPage = page
        stripper.endPage = page
        text.append(stripper.getText(document)).append("\n\n")
        page++
      }
      return text.toString().take(MAX_CHARS)
    }
  }

  private fun readText(input: InputStream): String {
    val out = ByteArrayOutputStream()
    val buffer = ByteArray(16 * 1024)
    while (out.size() < MAX_CHARS * 2) {
      val n = input.read(buffer)
      if (n < 0) break
      out.write(buffer, 0, n)
    }
    val bytes = out.toByteArray()
    val decoder = Charsets.UTF_8.newDecoder()
        .onMalformedInput(CodingErrorAction.REPORT)
        .onUnmappableCharacter(CodingErrorAction.REPORT)
    val text = try {
      decoder.decode(ByteBuffer.wrap(bytes)).toString()
    } catch (e: CharacterCodingException) {
      // Old Russian text files are usually Windows-1251.
      String(bytes, Charset.forName("windows-1251"))
    }
    return text.removePrefix("﻿").take(MAX_CHARS)
  }

  override fun invalidate() {
    super.invalidate()
    executor.execute { sounds.release() }
    executor.shutdown()
  }

  companion object {
    private const val MAX_CHARS = 1_500_000
  }
}
