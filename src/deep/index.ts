import type { Stage } from '../engine/stage';
import { CellStage } from './cell';
import { MitoStage } from './mito';
import { MembraneStage } from './membrane';
import { CortexStage } from './cortex';
import { AxonemeStage } from './axoneme';
import { ValveStage, PoresStage } from './valve';
import { NucleusStage } from './nucleus';
import { DnaStage } from './dna';
import { SarcomereStage } from './sarcomere';
import { ChloroplastStage } from './chloroplast';
import { BacteriumStage } from './bacterium';
import { MotorStage } from './motor';
import { CuticleStage } from './cuticle';
import { PellicleStage } from './pellicle';
import { SomaticStage } from './somatic';

export function deepStages(): Stage[] {
  return [new CellStage(), new NucleusStage(), new DnaStage(), new MitoStage(), new MembraneStage('atp'), new MembraneStage('membrane'), new MembraneStage('thylakoid'), new SarcomereStage(), new ChloroplastStage(), new SomaticStage(), new CortexStage(), new AxonemeStage(), new ValveStage(), new PoresStage(), new CuticleStage(), new PellicleStage(), new BacteriumStage(), new MotorStage()];
}
