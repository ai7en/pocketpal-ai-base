package com.pocketpal

import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTrack
import android.util.Log
import kotlin.math.PI
import kotlin.math.sin
import kotlin.random.Random

/** Sounds made on the spot, so the app carries no audio files. */
class DndSounds {
  private var ambience: AudioTrack? = null
  private var dice: AudioTrack? = null

  fun playDice() {
    dice?.release()
    dice = play(rattle(), loop = false)
  }

  fun setAmbience(kind: String) {
    ambience?.release()
    ambience = when (kind) {
      "fire" -> play(fire(), loop = true)
      "rain" -> play(rain(), loop = true)
      "wind" -> play(wind(), loop = true)
      else -> null
    }
  }

  fun release() {
    ambience?.release()
    dice?.release()
    ambience = null
    dice = null
  }

  /** Sound is a nicety: a device that refuses it must not break the game. */
  private fun play(samples: FloatArray, loop: Boolean): AudioTrack? =
      try {
        val pcm = ShortArray(samples.size) { (samples[it].coerceIn(-1f, 1f) * Short.MAX_VALUE).toInt().toShort() }
        val track = AudioTrack.Builder()
            .setAudioAttributes(
                AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_GAME)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .build())
            .setAudioFormat(
                AudioFormat.Builder()
                    .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                    .setSampleRate(RATE)
                    .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                    .build())
            .setTransferMode(AudioTrack.MODE_STATIC)
            .setBufferSizeInBytes(pcm.size * 2)
            .build()
        track.write(pcm, 0, pcm.size)
        if (loop) {
          track.setLoopPoints(0, pcm.size, -1)
        }
        track.play()
        track
      } catch (e: RuntimeException) {
        Log.w("DndSounds", "could not play", e)
        null
      }

  private fun noise() = Random.nextFloat() * 2f - 1f

  /** Short sharp knocks, further and further apart. */
  private fun rattle(): FloatArray {
    val out = FloatArray(RATE * 7 / 10)
    var at = 0
    var gap = RATE / 40
    var loud = 0.7f
    while (at < out.size) {
      var level = loud
      var i = at
      while (i < out.size && level > 0.01f) {
        out[i] += noise() * level
        level *= 0.985f
        i++
      }
      at += gap
      gap = gap * 13 / 10
      loud *= 0.85f
    }
    return out
  }

  private fun rain(): FloatArray {
    var low = 0f
    var drop = 0f
    return FloatArray(RATE * SECONDS) {
      low += (noise() - low) * 0.35f
      if (Random.nextInt(900) == 0) drop = 0.25f
      drop *= 0.97f
      low * 0.16f + noise() * drop * 0.4f
    }
  }

  private fun fire(): FloatArray {
    var rumble = 0f
    var crack = 0f
    return FloatArray(RATE * SECONDS) {
      rumble += (noise() - rumble) * 0.02f
      if (Random.nextInt(2500) == 0) crack = 0.15f + Random.nextFloat() * 0.25f
      crack *= 0.985f
      rumble * 0.5f + noise() * crack
    }
  }

  private fun wind(): FloatArray {
    var first = 0f
    var second = 0f
    val size = RATE * SECONDS
    return FloatArray(size) {
      first += (noise() - first) * 0.03f
      second += (first - second) * 0.08f
      // One whole swell per loop, so the join is not heard.
      val swell = 0.6f + 0.4f * sin(2.0 * PI * it / size).toFloat()
      second * 1.4f * swell
    }
  }

  private companion object {
    const val RATE = 22050
    const val SECONDS = 8
  }
}
