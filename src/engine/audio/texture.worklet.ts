export {};
declare abstract class AudioWorkletProcessor { readonly port: MessagePort; }
declare function registerProcessor(name: string, processor: new () => AudioWorkletProcessor): void;
declare const sampleRate: number;

class TextureProcessor extends AudioWorkletProcessor {
  private settings = { crusher: false, vinyl: false, bits: 8, hold: 4, mix: 100, wear: 50 };
  private held = [0, 0];
  private tone = [0, 0];
  private count = 0;
  private pop = 0;
  constructor() {
    super();
    this.port.onmessage = ({ data }) => { this.settings = data; this.count = 0; };
  }
  process(inputs: Float32Array[][], outputs: Float32Array[][]) {
    const input = inputs[0], output = outputs[0];
    if (!input.length) return true;
    const fx = this.settings;
    const levels = 2 ** (fx.bits - 1);
    const amount = fx.crusher ? fx.mix / 100 : 0;
    const wear = fx.vinyl ? fx.wear / 100 : 0;
    const filter = 1 - Math.exp(-2 * Math.PI * (17500 - 15500 * wear) / sampleRate);
    for (let i = 0; i < output[0].length; i++) {
      let noise = 0;
      if (wear) {
        if (Math.random() < 22 * wear / sampleRate) this.pop = (Math.random() - .5) * .09;
        noise = wear * ((Math.random() - .5) * .006 + this.pop);
        this.pop *= .84;
      }
      for (let ch = 0; ch < output.length; ch++) {
        const dry = input[ch % input.length][i];
        if (!this.count) this.held[ch] = Math.round(dry * levels) / levels;
        const signal = dry + amount * (this.held[ch] - dry);
        this.tone[ch] += filter * (signal - this.tone[ch]);
        output[ch][i] = wear ? signal + wear * (Math.tanh(this.tone[ch] * 1.18) - signal) + noise : signal;
      }
      this.count = (this.count + 1) % fx.hold;
    }
    return true;
  }
}
registerProcessor("wave-texture", TextureProcessor);
